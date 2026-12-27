'use client'

import { useState } from 'react'
import type { TileMediaItemDto } from '@/lib/dto/types'

interface TilePhotosProps {
  media: TileMediaItemDto[]
  initialId: string | null
  title: string | null
}

export function TilePhotos({ media, initialId, title }: TilePhotosProps) {
  const [selected, setSelected] = useState(initialId)
  const active = media.find(item => item.id === selected) ?? media[0]
  return (
    <figure className="min-w-0 lg:sticky lg:top-20">
      <div className="max-md:-mx-4 bg-stone-100 md:rounded-2xl overflow-hidden">
        <img src={active.display_url || active.original_url} alt={title || 'Tile image'}
          className="w-full h-auto max-h-[64dvh] object-contain" fetchPriority="high"
          width={active.width} height={active.height} />
      </div>
      {media.length > 1 && (
        <div className="flex gap-1 overflow-x-auto py-2" aria-label="Photos" role="group">
          {media.map((item, index) => (
            <button key={item.id} aria-label={`Photo ${index + 1}`} aria-pressed={active.id === item.id}
              onClick={() => setSelected(item.id)}
              className="size-12 shrink-0 rounded-xl border-2 border-transparent aria-pressed:border-stone-900 p-0.5">
              <img src={item.thumbnail_url} alt="" loading="lazy" className="size-full rounded-lg object-cover" />
            </button>
          ))}
        </div>
      )}
      <figcaption className="mt-2 text-xs text-stone-500 tabular-nums text-center">
        {active.width} × {active.height} px
      </figcaption>
    </figure>
  )
}
