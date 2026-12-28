'use client'

import Link from '@/components/pending-link'
import { useEffect, useRef, useState } from 'react'

interface SearchPhoto {
  id: string
  title: string | null
  thumbnail?: string | null
}

export function SearchPhotos({ photos }: { photos: SearchPhoto[] }) {
  const grid = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState<Set<string>>(() => new Set())

  // Keep eager photos warm. For the rest, avoid Next's offscreen prefetch margin.
  useEffect(() => {
    if (!grid.current || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(entries => {
      const visible = entries.filter(entry => entry.isIntersecting)
      if (!visible.length) return
      for (const entry of visible) observer.unobserve(entry.target)
      setSeen(previous => {
        const next = new Set(previous)
        for (const entry of visible) next.add(entry.target.getAttribute('href')!)
        return next
      })
    })
    for (const link of grid.current.querySelectorAll('a')) observer.observe(link)
    return () => observer.disconnect()
  }, [photos])

  return (
    <div ref={grid} className="grid grid-cols-3 md:grid-cols-5 gap-0.5 max-md:-mx-4">
      {photos.map((photo, index) => (
        <Link key={photo.id} href={`/tiles/${photo.id}`} aria-label={photo.title || 'View photo'}
          prefetch={index < 3 || seen.has(`/tiles/${photo.id}`) ? null : false}
          data-testid={`search-result-tile-${photo.id}`} className="min-w-0 scroll-mb-24">
          <div className="aspect-square bg-gray-100">
            {photo.thumbnail && (
              <img src={photo.thumbnail} alt="" loading={index < 3 ? 'eager' : 'lazy'}
                fetchPriority={index === 0 ? 'high' : 'auto'} className="size-full object-cover" />
            )}
          </div>
          {photo.title && <p className="gallery-title truncate px-1 py-1 text-xs">{photo.title}</p>}
        </Link>
      ))}
    </div>
  )
}
