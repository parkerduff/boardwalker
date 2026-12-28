'use client'

import { useServerInsertedHTML } from 'next/navigation'
import { useLayoutEffect } from 'react'

// Only limit native lazy loading if we can also release it before hydration.
// The observer covers tall screens and restored positions in streamed markup.
const coverBootstrap = `(() => {
  if (!window.IntersectionObserver) return
  const pending = new MutationObserver(() => {
    const marker = document.getElementById('gallery-cover-limit')
    if (!marker) return
    pending.disconnect()
    if (window.scrollY) return
    const list = marker.parentElement
    // Don't let an earlier reveal crowd out the first row on slow links.
    const eager = list.querySelectorAll('img[loading="eager"]')
    if (eager.length && !Array.from(eager).some(image => image.complete)) {
      const controller = new AbortController()
      const release = () => {
        controller.abort()
        list.removeAttribute('data-first-row')
      }
      const options = { capture: true, signal: controller.signal }
      list.setAttribute('data-first-row', '')
      list.addEventListener('load', release, options)
      list.addEventListener('error', release, options)
      list.addEventListener('gallery-hydrated', release, options)
      window.addEventListener('scroll', release, options)
    }
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        entry.target.removeAttribute('data-later')
        observer.unobserve(entry.target)
      }
    })
    list.querySelectorAll('[data-later]').forEach(card => observer.observe(card))
    list.addEventListener('gallery-hydrated', () => observer.disconnect(), { once: true })
    list.setAttribute('data-limit', '')
  })
  pending.observe(document, { childList: true, subtree: true })
  document.addEventListener('DOMContentLoaded', () => pending.disconnect(), { once: true })
})()`

const preferences = [
  ['data-board-masonry', 'boardwalker:layout', 'masonry'],
  ['data-home-grid', 'boardwalker:home-layout', 'grid'],
  ['data-titles', 'boardwalker:titles', 'true'],
] as const

// Keep the streamed card intact for hydration. Only the pressed effect expires;
// the modal stays dismissible until BoardViewer commits or the tap is cancelled.
const bootstrap = `try {
  for (const [attribute, key, value] of ${JSON.stringify(preferences)}) {
    document.documentElement.toggleAttribute(attribute, localStorage.getItem(key) === value)
  }
} catch {}
{
  let pending
  const chunks = location.origin + '/_next/static/chunks/'
  let failed = false
  function scriptError(event) {
    const script = event.target
    if (script instanceof HTMLScriptElement && script.src.startsWith(chunks)) {
      failed = true
      clear()
    }
  }
  function clear() {
    pending?.feedback?.cancel()
    pending?.controller.abort()
    pending = undefined
  }
  async function preview(tap) {
    const {card, signal} = tap
    const cover = card.querySelector('img')
    const list = card.closest('ul[data-gallery="board"]')
    if (!list || !cover || !cover.src || card.hasAttribute('data-album') ||
        !matchMedia('(width < 48rem) and (orientation: portrait) and (pointer: coarse)').matches) return
    if (failed || performance.getEntriesByType('resource').some(entry =>
      entry.initiatorType === 'script' && entry.name.startsWith(chunks) &&
      (entry.responseStatus >= 400 || (!entry.responseStatus && entry.decodedBodySize === 0)))) return

    await cover.decode()
    if (signal.aborted || !card.isConnected || !cover.currentSrc) return
    const image = new Image()
    image.dataset.startPreview = ''
    image.className = 'absolute inset-0 size-full object-contain'
    image.alt = ''
    image.src = cover.currentSrc
    await image.decode()
    if (signal.aborted || !card.isConnected || location.href !== tap.href) return
    const layer = document.createElement('dialog')
    layer.className = 'fixed inset-0 m-0 size-full max-w-none max-h-none backdrop:bg-transparent'
    layer.style.backgroundColor = '#090909'
    layer.setAttribute('aria-label', 'Photo preview')
    layer.innerHTML = '<div class="viewer-content">' +
      '<div class="viewer-stage relative min-w-0 min-h-0 flex items-center justify-center overflow-hidden">' +
        '<div class="viewer-count hidden"><span></span></div>' +
        '<div class="viewer-track relative size-full min-h-0">' +
          '<div class="viewer-slide absolute inset-0 flex items-center justify-center">' +
            '<div class="viewer-image relative flex items-center justify-center size-full min-h-0"></div>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<footer class="viewer-tools relative text-white text-sm">' +
        '<button type="button" aria-label="Close preview" class="viewer-control viewer-done h-11">' +
          '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" stroke="currentColor" fill="none">' +
            '<path stroke-linecap="round" stroke-width="1.5" d="M5 5l14 14M19 5 5 19"/>' +
          '</svg>' +
        '</button>' +
      '</footer></div>'
    const box = layer.querySelector('.viewer-image')
    box.style.aspectRatio = cover.getAttribute('width') + '/' + cover.getAttribute('height')
    box.append(image)
    const label = card.dataset.caption ?? card.querySelector('.gallery-title')?.textContent
    if (label) {
      const caption = document.createElement('span')
      caption.className = 'viewer-caption hidden'
      caption.textContent = label
      box.after(caption)
    }
    const count = layer.querySelector('.viewer-count')
    const cards = Array.from(list.querySelectorAll('button[data-tile-id]'))
    count.prepend(String(cards.indexOf(card) + 1))
    count.append(String(cards.length))

    const watch = new MutationObserver(() => {
      if (!card.isConnected || !layer.isConnected || !layer.open || location.href !== tap.href) clear()
    })
    signal.addEventListener('abort', () => {
      watch.disconnect()
      if (layer.open) layer.close()
      layer.remove()
    })
    layer.querySelector('button').onclick = clear
    layer.oncancel = clear
    document.body.append(layer)
    try {
      layer.showModal()
    } catch {
      layer.remove()
      return
    }
    tap.visible = true
    watch.observe(document.body, {childList:true, subtree:true, attributes:true, attributeFilter:['open']})
  }
  function capture(event) {
    if (event.defaultPrevented || event.button !== 0) return
    const card = event.target.closest?.('button[data-tile-id]')
    if (!card) return
    event.stopImmediatePropagation()
    if (pending) return
    const selected = new URLSearchParams(location.search).get('tile')
    if (selected && card.closest('ul')?.querySelector('button[data-tile-id="' + CSS.escape(selected) + '"]')) return
    const controller = new AbortController()
    const {signal} = controller
    pending = { card, href: location.href, controller, signal, finish: clear }
    pending.feedback = card.animate?.({ opacity: [0.65, 0.65] }, 2500)
    window.addEventListener('pagehide', clear, {signal})
    window.addEventListener('popstate', clear, {signal})
    window.addEventListener('hashchange', clear, {signal})
    window.navigation?.addEventListener('currententrychange', () => {
      if (location.href !== pending?.href) clear()
    }, {signal})
    // A broken or unavailable thumbnail must not prevent a normal open.
    preview(pending).catch(() => {})
  }
  window.addEventListener('error', scriptError, true)
  document.addEventListener('click', capture, true)
  window.takeGalleryTap = list => {
    document.removeEventListener('click', capture, true)
    delete window.takeGalleryTap
    const tap = pending
    const valid = tap && tap.href === location.href && list.contains(tap.card)
    if (!valid || !tap.visible) clear()
    const stop = () => window.removeEventListener('error', scriptError, true)
    if (pending) tap.signal.addEventListener('abort', stop, {once:true})
    else stop()
    if (valid) return tap
  }
}`

export interface GalleryTap {
  card: HTMLButtonElement
  visible?: boolean
  signal: AbortSignal
  finish: () => void
}

declare global {
  interface Window {
    takeGalleryTap?: (list: HTMLUListElement) => GalleryTap | undefined
  }
}

export function GalleryBootstrap() {
  // Run once before the gallery stream. A script after the last card can
  // make the whole list miss React's first boundary reveal.
  let inserted = false
  useServerInsertedHTML(() => {
    if (inserted) return null
    inserted = true
    return <script dangerouslySetInnerHTML={{ __html: bootstrap + ';' + coverBootstrap }} />
  })

  useLayoutEffect(() => {
    try {
      for (const [attribute, key, value] of preferences) {
        document.documentElement.toggleAttribute(attribute, localStorage.getItem(key) === value)
      }
    } catch {
      // Storage is optional.
    }
  }, [])
  return null
}

export function TitlePreference({ onSelect }: { onSelect: () => void }) {
  function toggle() {
    const titles = document.documentElement.toggleAttribute('data-titles')
    try {
      localStorage.setItem('boardwalker:titles', String(titles))
    } catch {
      // The document preference still works without storage.
    }
    onSelect()
  }

  return (
    <button
      type="button"
      className="flex items-center text-sm text-gray-700 w-full hover:bg-gray-100"
      onClick={toggle}
    >
      <span aria-hidden="true" className="text-base">Aa</span>
      <span className="gallery-title">Hide titles</span>
      <span className="show-titles">Show titles</span>
    </button>
  )
}
