'use client'

import { useLayoutEffect } from 'react'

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
