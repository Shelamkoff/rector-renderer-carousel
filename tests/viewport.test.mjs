import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { createCarouselRenderer } from '@shelamkoff/rector-renderer-carousel'

test('HTML slides retain their own content and update viewport dimensions after mounting in a window', { timeout: 5000 }, async t => {
  const { window } = new JSDOM('<main></main>', { url: 'https://reader.test/', pretendToBeVisual: true })
  const { document } = window
  window.matchMedia = media => new class extends window.EventTarget {
    media = media
    get matches() { return window.innerWidth >= 800 }
  }()
  window.ResizeObserver = class { observe() {} disconnect() {} }
  const renderer = createCarouselRenderer('reader', {})
  const html = '<article style="margin-left:10vw; padding-top:5vh">Local news</article>'
  const data = renderer.schema.encode({ slides: [{ id: 'a', type: 'html', html }] }).data
  const output = renderer.render({ type: 'carousel', id: 'one', data },
    text => document.createTextNode(text), {
      ownerDocument: document.implementation.createHTMLDocument(),
      contentStyles: [
        'article { margin: 3vmin; width: 40vw; --label: "10vw" }',
        '@media (min-width: 800px) { article { font-size: 2vw } }',
        '@supports (width: 1vw) { article { padding: 3svh; --hint: url("sprite-10vw.png") } }',
      ],
    })
  t.after(() => { renderer.destroy(output); window.close() })
  const frame = output.querySelector('iframe')
  window.innerWidth = 1000
  window.innerHeight = 600
  document.querySelector('main').append(output)
  const child = frame.contentDocument
  Object.defineProperty(child, 'URL', { value: 'about:srcdoc' })
  child.adoptedStyleSheets ??= []
  // The frame loads before the asynchronous projection has mounted the article.
  await new Promise((resolve, reject) => {
    const observer = new window.MutationObserver(() => {
      if (!child.querySelector('article')) return
      observer.disconnect()
      resolve()
    })
    observer.observe(child, { childList: true, subtree: true })
    frame.addEventListener('error', () => {
      observer.disconnect()
      reject(new Error('HTML projection failed'))
    }, { once: true })
  })
  const article = child.querySelector('article')
  assert.equal(article.textContent, 'Local news')
  assert.equal(article.style.marginLeft, '100px')
  const [sheet, wide, conditional] = child.adoptedStyleSheets
  assert.equal(wide.cssRules[0].media.mediaText, 'all')
  assert.equal(wide.cssRules[0].cssRules[0].style.fontSize, '20px')
  assert.equal(conditional.cssRules[0].cssRules[0].style.padding, '18px')
  assert.equal(sheet.cssRules[0].style.width, '400px')
  assert.equal(sheet.cssRules[0].style.margin, '18px')
  window.innerWidth = 300
  window.innerHeight = 800
  window.dispatchEvent(new window.Event('resize'))
  assert.equal(article.style.marginLeft, '30px')
  assert.equal(article.style.paddingTop, '40px')
  assert.equal(sheet.cssRules[0].style.width, '120px')
  assert.equal(sheet.cssRules[0].style.margin, '9px')
  assert.equal(wide.cssRules[0].media.mediaText, 'not all')
  assert.equal(conditional.cssRules[0].cssRules[0].style.padding, '24px')
  assert.match(conditional.cssRules[0].cssRules[0].style.getPropertyValue('--hint'), /sprite-10vw\.png/)
  assert.equal(sheet.cssRules[0].style.getPropertyValue('--label'), '"10vw"')
  renderer.destroy(output)
  assert.equal(frame.isConnected, false)
})
