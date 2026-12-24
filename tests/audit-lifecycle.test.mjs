import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'
import { createCarouselRenderer } from '@shelamkoff/rector-renderer-carousel'

function slides(t, records, options = {}) {
  const { window } = new JSDOM('<main></main>', { url: 'https://reader.test/', pretendToBeVisual: true })
  const { document } = window
  const ownerDocument = document.implementation.createHTMLDocument()
  const renderer = createCarouselRenderer('reader', {})
  const block = { type: 'carousel', id: 'group', ...renderer.schema.encode({ slides: records, options }) }
  const output = renderer.render(block, text => ownerDocument.createTextNode(text), {
    ownerDocument, contentStyleScopeId: 'news',
  })
  const destroy = () => renderer.destroy(output)
  t.after(() => { destroy(); window.close() })
  return { window, document, output, destroy }
}

test('an HTML slide with a failed observer retires without breaking its sibling', { timeout: 5000 }, async t => {
  const { window, document, output, destroy } = slides(t, [
    { type: 'html', id: 'first', html: '<p>Unavailable</p>' },
    { type: 'html', id: 'next', html: '<p style="padding-left:5vw">Available</p>' },
  ])
  const [first, next] = output.querySelectorAll('iframe')
  const observers = new Set()
  const broken = new Promise(resolve => first.addEventListener('error', resolve, { once: true }))
  const loaded = new Promise((resolve, reject) => {
    next.addEventListener('error', () => reject(new Error('second slide failed')))
    window.ResizeObserver = class {
      observe(body) {
        observers.add(this)
        if (body.ownerDocument === first.contentDocument) throw new Error('layout unavailable')
        resolve(body)
      }
      disconnect() { observers.delete(this) }
    }
  })
  window.innerWidth = 1000
  document.querySelector('main').append(output)
  for (const frame of [first, next]) {
    const child = frame.contentDocument
    Object.defineProperty(child, 'URL', { value: 'about:srcdoc' })
    child.adoptedStyleSheets ??= []
  }
  const body = await loaded
  await broken
  assert.equal(first.isConnected, false)
  assert.equal(observers.size, 1)
  assert.equal(body.textContent, 'Available')
  assert.equal(body.querySelector('p').style.paddingLeft, '50px')
  window.innerWidth = 400
  window.dispatchEvent(new window.Event('resize'))
  assert.equal(body.querySelector('p').style.paddingLeft, '20px')
  first.dispatchEvent(new window.Event('load'))
  assert.equal(output.querySelector('iframe'), next)
  destroy()
  assert.equal(observers.size, 0)
  assert.equal(next.isConnected, false)
})

test('a failed media cleanup still releases later frames and caption styling exactly once', t => {
  const { output, destroy } = slides(t, [
    { type: 'video', id: 'movie', src: '/intro.mp4', caption: 'Intro' },
    { type: 'html', id: 'article', html: '<p>Story</p>' },
  ], { aspectRatio: '16 / 9' })
  const video = output.querySelector('video')
  assert.equal(output.getAttribute('data-oe-content-owner'), 'news')
  assert.equal(output.querySelector('figcaption').getAttribute('data-oe-content-field'), 'news')
  assert.deepEqual([...output.querySelectorAll('figure')].map(el => el.style.aspectRatio), ['16 / 9', '16 / 9'])
  const failed = new Error('device gone')
  let pauses = 0
  video.pause = () => { pauses++; throw failed }
  assert.throws(destroy, error => error === failed)
  assert.equal(output.querySelector('iframe'), null)
  assert.equal(output.hasAttribute('data-oe-content-owner'), false)
  destroy()
  assert.equal(pauses, 1)
})
