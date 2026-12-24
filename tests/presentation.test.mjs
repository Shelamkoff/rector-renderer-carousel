import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'
import { createCarouselRenderer } from '@shelamkoff/rector-renderer-carousel'

test('a static mixed carousel labels images and video without losing their respective captions', t => {
  const { window } = new JSDOM('<main></main>', { url: 'https://example.test/', pretendToBeVisual: true })
  // Detached documents have no browsing context, so rendering must stay static.
  const document = window.document.implementation.createHTMLDocument()
  t.after(() => window.close())
  const renderer = createCarouselRenderer('reader', {})
  const render = data => renderer.render({ type: renderer.type, id: 'one', data },
    text => document.createTextNode(text), { ownerDocument: document })
  const data = renderer.schema.encode({ slides: [
    { id: 'one', type: 'image', src: '/one.png', alt: 'Mountains', caption: 'First' },
    { id: 'two', type: 'video', src: '/two.mp4', alt: 'Waves', caption: 'Second' },
  ] }).data
  const output = render(data)
  assert.equal(output.querySelector('img').alt, 'Mountains')
  assert.equal(output.querySelector('video').getAttribute('aria-label'), 'Waves')
  assert.deepEqual([...output.querySelectorAll('figcaption')].map(c => c.textContent), ['First', 'Second'])
  renderer.destroy(output)
  renderer.destroy(output)
})

test('an HTML slide adopted by a window before load releases its embedded document', { timeout: 5000 }, async t => {
  const { window } = new JSDOM('<main></main>', { url: 'https://example.test/', pretendToBeVisual: true })
  t.after(() => window.close())
  const document = window.document.implementation.createHTMLDocument()
  const renderer = createCarouselRenderer('reader', {})
  const data = renderer.schema.encode({ slides: [
    { id: 'dec', type: 'html', html: '<p>Issue for <strong>December</strong> <a href="#notes">Notes</a></p>' },
  ] }).data
  const output = renderer.render({ type: renderer.type, id: 'one', data },
    text => document.createTextNode(text), { ownerDocument: document })
  // jsdom creates an about:blank document for srcdoc and has no layout observer.
  // Keep the frame's own window, nodes and load event.
  const observed = new Set()
  window.ResizeObserver = class {
    observe(element) { observed.add(element) }
    disconnect() { observed.clear() }
  }
  const frame = output.querySelector('iframe')
  const ready = new Promise((resolve, reject) => {
    frame.addEventListener('error', () => reject(new Error('Frame initialization failed')), { once: true })
    frame.addEventListener('load', () => {
      const body = frame.contentDocument.body
      const changed = new window.MutationObserver(() => {
        if (!body.querySelector('strong')) return
        changed.disconnect()
        resolve(body)
      })
      changed.observe(body, { childList: true, subtree: true })
    }, { once: true })
  })
  window.document.body.append(output)
  Object.defineProperty(frame.contentDocument, 'URL', { value: 'about:srcdoc' })
  frame.contentDocument.adoptedStyleSheets ??= []
  const body = await ready
  assert.equal(body.querySelector('strong').textContent, 'December')
  assert.equal(observed.has(body), true)
  const child = frame.contentWindow
  const link = body.querySelector('a')
  const measure = async () => {
    body.dispatchEvent(new child.Event('change', { bubbles: true }))
    await new Promise(resolve => window.setTimeout(resolve, 0))
  }
  body.style.margin = '0'
  body.getBoundingClientRect = () => new child.DOMRect(0, 0, 400, 1234.5)
  await measure()
  assert.equal(frame.style.height, '1235px')
  body.getBoundingClientRect = () => new child.DOMRect(0, 0, 400, 320)
  link.style.position = 'fixed'
  link.getClientRects = () => [new child.DOMRect(0, 0, 70, 18)]
  await measure()
  assert.equal(frame.style.height, window.innerHeight + 'px')
  for (const [type, button] of [['click', 0], ['auxclick', 1]]) {
    const event = new child.MouseEvent(type, { bubbles: true, cancelable: true, button })
    assert.equal(link.dispatchEvent(event), false)
  }
  const height = frame.style.height
  renderer.destroy(output)
  await new Promise(resolve => window.setTimeout(resolve, 0))
  assert.equal(frame.style.height, height)
  assert.equal(frame.isConnected, false)
  assert.equal(observed.size, 0)
})
