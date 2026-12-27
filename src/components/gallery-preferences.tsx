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

// Read before streamed cards paint, and restore if React recreates the document.
const bootstrap = `try {
  for (const [attribute, key, value] of ${JSON.stringify(preferences)}) {
    document.documentElement.toggleAttribute(attribute, localStorage.getItem(key) === value)
  }
} catch {}`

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
