'use client'

import { useLayoutEffect } from 'react'

const preferences = [
  ['data-board-masonry', 'boardwalker:layout', 'masonry'],
  ['data-home-grid', 'boardwalker:home-layout', 'grid'],
  ['data-titles', 'boardwalker:titles', 'true'],
] as const

// Run before streamed cards paint. Hold the pressed state with Web Animations
// so the server markup stays untouched while React hydrates. Bound only the
// visual effect: a late runtime can still consume the tap after it expires.
const bootstrap = `try {
  for (const [attribute, key, value] of ${JSON.stringify(preferences)}) {
    document.documentElement.toggleAttribute(attribute, localStorage.getItem(key) === value)
  }
} catch {}
{
  let pending
  function clear() {
    pending?.feedback?.cancel()
    pending = undefined
    window.removeEventListener('pagehide', clear)
    window.removeEventListener('popstate', clear)
  }
  function capture(event) {
    if (event.defaultPrevented || event.button !== 0) return
    const card = event.target.closest?.('button[data-tile-id]')
    if (!card) return
    event.stopImmediatePropagation()
    if (pending) return
    const selected = new URLSearchParams(location.search).get('tile')
    if (selected && card.closest('ul')?.querySelector('button[data-tile-id="' + CSS.escape(selected) + '"]')) return
    pending = { card, href: location.href }
    pending.feedback = card.animate?.({ opacity: [0.65, 0.65] }, 2500)
    window.addEventListener('pagehide', clear)
    window.addEventListener('popstate', clear)
  }
  document.addEventListener('click', capture, true)
  window.takeGalleryTap = () => {
    document.removeEventListener('click', capture, true)
    delete window.takeGalleryTap
    const tap = pending
    clear()
    return tap
  }
}`

declare global {
  interface Window {
    takeGalleryTap?: () => { card: HTMLButtonElement; href: string } | undefined
  }
}

export function GalleryBootstrap() {
  useLayoutEffect(() => {
    try {
      for (const [attribute, key, value] of preferences) {
        document.documentElement.toggleAttribute(attribute, localStorage.getItem(key) === value)
      }
    } catch {
      // Storage is optional.
    }
  }, [])
  return <script dangerouslySetInnerHTML={{ __html: bootstrap }} />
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
