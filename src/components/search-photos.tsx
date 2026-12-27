'use client'

import Link from '@/components/pending-link'

interface SearchPhoto {
  id: string
  title: string | null
  thumbnail?: string | null
}

export function SearchPhotos({ photos }: { photos: SearchPhoto[] }) {
  return (
    <div className="grid grid-cols-3 md:grid-cols-5 gap-0.5 max-md:-mx-4">
      {photos.map((photo, index) => (
        <Link key={photo.id} href={`/tiles/${photo.id}`} aria-label={photo.title || 'View photo'}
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
