import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { createCarouselRenderer } from '@shelamkoff/rector-renderer-carousel'

function browser(t) {
  const { window } = new JSDOM('<main></main>', { url: 'https://reader.test/', pretendToBeVisual: true })
  t.after(() => window.close())
  window.matchMedia = media => Object.assign(new window.EventTarget(), { media, matches: false })
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'HTMLElement')
  Object.defineProperty(globalThis, 'HTMLElement', { value: window.HTMLElement, configurable: true })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'HTMLElement', previous)
    else delete globalThis.HTMLElement
  })
  window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
  return window.document
}

const photos = ['a', 'b', 'c'].map(id => ({ type: 'image', id, src: '/' + id + '.jpg', caption: 'Photo ' + id }))

test('localized carousel controls retain accessible names when an entry is blank', t => {
  const document = browser(t)
  const renderer = createCarouselRenderer('article', {
    'renderer.carousel.label': ' Pictures ',
    'renderer.carousel.next': 'Следующий',
    'renderer.carousel.previous': '   ',
    'renderer.carousel.page': 'Страница',
    'renderer.carousel.slide': 'Фото',
    'renderer.carousel.controls': 'Управление',
  })
  const { data } = renderer.schema.encode({ slides: photos, options: {
    thumbnails: true, navigation: true, pagination: true, transitionDuration: 0,
    plugins: { controls: { counter: true, playPause: false, progress: false } },
  } })
  const output = renderer.render({ type: 'carousel', id: 'one', data },
    text => document.createTextNode(text), { ownerDocument: document })
  t.after(() => renderer.destroy(output))
  document.querySelector('main').appendChild(output)
  const label = selector => output.querySelector(selector)?.getAttribute('aria-label')
  assert.equal(output.getAttribute('aria-label'), 'Pictures')
  assert.equal(label('.carousel__arrow--next'), 'Следующий')
  assert.equal(label('.carousel__arrow--prev'), 'Previous slide')
  assert.equal(label('.carousel__controls'), 'Управление')
  assert.equal(label('.carousel__dot'), 'Страница 1')
  assert.equal(label('.carousel__thumb'), 'Фото 1')
  output.querySelector('.carousel__arrow--next').click()
  assert.equal(label('.carousel__dot'), 'Страница 1')
  assert.equal(label('.carousel__thumb'), 'Фото 1')
})

function withViewport(document) {
  const view = document.defaultView
  let width = 600
  let resize
  Object.defineProperty(view.HTMLElement.prototype, 'offsetWidth', { get: () => width })
  view.ResizeObserver = class {
    constructor(callback) { this.callback = callback }
    observe(element) {
      if (element.classList.contains('carousel__viewport')) resize = this.callback
    }
    unobserve() {}
    disconnect() {}
  }
  return async size => {
    width = size
    resize()
    await new Promise(resolve => view.requestAnimationFrame(resolve))
  }
}

test('page indicators keep localized counts after navigation and resize', async t => {
  const document = browser(t)
  const resize = withViewport(document)
  for (const [locale, expected] of [
    [{ 'renderer.carousel.page': 'Страница' }, ['Страница 1 / 3', 'Страница 2 / 3', 'Страница 3 / 3']],
    [{ 'renderer.carousel.pageStatus': 'Страница {current} из {total}' }, ['Страница 1 из 3', 'Страница 2 из 3', 'Страница 3 из 3']],
    [{}, ['Page 1 of 3', 'Page 2 of 3', 'Page 3 of 3']],
  ]) {
    const renderer = createCarouselRenderer('article', locale)
    const { data } = renderer.schema.encode({ slides: photos, options: {
      navigation: true, pagination: true, transitionDuration: 0,
      plugins: { dots: { clickable: false } },
    } })
    const output = renderer.render({ type: 'carousel', id: 'one', data },
      text => document.createTextNode(text), { ownerDocument: document })
    t.after(() => renderer.destroy(output))
    document.querySelector('main').appendChild(output)
    const labels = () => [...output.querySelectorAll('.carousel__dot[role="img"]')].map(dot => dot.getAttribute('aria-label'))
    assert.deepEqual(labels(), expected)
    output.querySelector('.carousel__arrow--next').click()
    assert.deepEqual(labels(), expected)
    assert.equal(output.querySelector('.carousel__dot[aria-current="page"]').getAttribute('aria-label'), expected[1])
    const original = output.querySelector('.carousel__dot')
    await resize(original.offsetWidth + 100)
    assert.notEqual(output.querySelector('.carousel__dot'), original)
    assert.deepEqual(labels(), expected)
  }
})

test('only videos that fully leave a multi-slide viewport pause, and going back does not autoplay', t => {
  const document = browser(t)
  withViewport(document)
  const renderer = createCarouselRenderer('article', {})
  const slides = photos.map(({ id }) => ({ id, type: 'video', src: '/' + id + '.mp4' }))
  const { data } = renderer.schema.encode({ slides, options: {
    slidesPerView: 2, navigation: true, transitionDuration: 0,
  } })
  const output = renderer.render({ type: 'carousel', id: 'one', data },
    text => document.createTextNode(text), { ownerDocument: document })
  t.after(() => renderer.destroy(output))
  document.querySelector('main').appendChild(output)
  const videos = [...output.querySelectorAll('video')]
  assert.equal(videos.length, 3)
  // jsdom has no media backend. Exercise the real carousel layout and events.
  for (const video of videos) {
    Object.defineProperty(video, 'paused', { value: true, writable: true })
    video.pause = () => {
      video.paused = true
      video.dispatchEvent(new document.defaultView.Event('pause'))
    }
    video.play = () => {
      video.paused = false
      video.dispatchEvent(new document.defaultView.Event('play'))
    }
  }
  videos[0].play()
  videos[1].play()
  output.querySelector('.carousel__arrow--next').click()
  assert.deepEqual(videos.map(video => video.paused), [true, false, true])
  videos[2].play()
  output.querySelector('.carousel__arrow--prev').click()
  assert.deepEqual(videos.map(video => video.paused), [true, false, true])
  renderer.destroy(output)
  assert.ok(videos.every(video => video.paused))
})

test('a responsive preset receives separate slide data and fresh plugin instances for each mount', t => {
  const document = browser(t)
  const snapshots = []
  const presets = {
    article(context) {
      snapshots.push(context)
      context.slides[0].caption = 'Local copy'
      return { transitionDuration: 0 }
    },
  }
  const renderer = createCarouselRenderer('article', {}, { runtimePresets: presets })
  presets.article = () => assert.fail('the installed registry must be stable')
  const { data } = renderer.schema.encode({ slides: photos, options: {
    runtimePreset: 'article', navigation: true, pagination: true,
    transition: { kind: 'surface-crossfade' },
    breakpoints: { 640: { transition: { kind: 'surface-page-turn' }, slidesPerView: 2 } },
    plugins: { keyboard: false, swipe: false, focusEffect: { opacity: 0.6 } },
  } })
  const render = () => renderer.render({ type: 'carousel', id: 'one', data },
    text => document.createTextNode(text), { ownerDocument: document })
  const first = render()
  t.after(() => renderer.destroy(first))
  const second = render()
  t.after(() => renderer.destroy(second))
  assert.equal(snapshots.length, 2)
  assert.equal(snapshots[0].root, first)
  assert.equal(snapshots[1].root, second)
  assert.equal(snapshots[1].ownerDocument, document)
  assert.equal(snapshots[0].options.breakpoints[640].slidesPerView, 2)
  assert.notEqual(snapshots[0].slides, snapshots[1].slides)
  assert.ok(snapshots[0].plugins.some(p => p.name === 'arrows'))
  assert.ok(snapshots[0].plugins.every(p => !snapshots[1].plugins.includes(p)))
  assert.equal(data.slides[0].caption, 'Photo a')
  assert.equal(first.querySelector('figcaption').textContent, 'Photo a')
  renderer.destroy(first)
  assert.equal(second.querySelector('figcaption').textContent, 'Photo a')
})
