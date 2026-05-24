'use client'

import { useState, useEffect, useRef, useMemo } from 'react'
import { prepare, layout, type PreparedText } from '@chenglou/pretext'
import Link from 'next/link'
import { TileMenu } from './tile-menu'

interface Tile {
  id: string
  title: string | null
  caption: string | null
  thumbnailUrl: string | null
  image_width: number
  image_height: number
  /**
   * Total media on the tile (>= 1). When > 1, the card shows a small
   * stacked-squares badge so users know the tile is a carousel.
   */
  mediaCount?: number
}

interface MasonryGridProps {
  tiles: Tile[]
  boardId: string
  isOwner: boolean
  onTileClick?: (tileId: string) => void
  basePath?: string
}

const CARD_PADDING_X = 12
const CARD_PADDING_Y = 12
const IMG_TEXT_GAP = 8
const TITLE_CAPTION_GAP = 4
const COL_GAP = 16
const ROW_GAP = 16
const TITLE_FONT = '14px system-ui, sans-serif'
const CAPTION_FONT = '12px system-ui, sans-serif'
const TITLE_LINE_HEIGHT = 20
const CAPTION_LINE_HEIGHT = 18

function CarouselBadge({ count }: { count: number }) {
  return (
    <div
      className="absolute top-2 right-2 flex items-center gap-1 px-2 py-1 rounded-md bg-black/55 backdrop-blur-sm text-white text-xs font-medium pointer-events-none"
      aria-label={`${count} images`}
      data-testid="tile-carousel-badge"
    >
      <svg className="w-3.5 h-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <rect x="4.5" y="4.5" width="9" height="9" rx="1.5" />
        <path d="M2.5 11V3.5A1.5 1.5 0 0 1 4 2h7.5" strokeLinecap="round" />
      </svg>
      <span>{count}</span>
    </div>
  )
}

export function MasonryGrid({ tiles, boardId, isOwner, onTileClick, basePath }: MasonryGridProps) {
  // For non-owner tile links, stay within the board context
  const tileBasePath = basePath ?? `/boards/${boardId}`
  const containerRef = useRef<HTMLDivElement>(null)
  const [containerWidth, setContainerWidth] = useState(0)
  const [preparedTitles, setPreparedTitles] = useState<Map<string, PreparedText>>(new Map())
  const [preparedCaptions, setPreparedCaptions] = useState<Map<string, PreparedText>>(new Map())

  // Responsive column count
  const columnCount = useMemo(() => {
    if (containerWidth < 640) return 2
    if (containerWidth < 768) return 3
    return 4
  }, [containerWidth])

  const columnWidth = useMemo(() => {
    if (containerWidth === 0) return 0
    return (containerWidth - COL_GAP * (columnCount - 1)) / columnCount
  }, [containerWidth, columnCount])

  // Prepare text measurements (title + caption)
  useEffect(() => {
    const titleMap = new Map<string, PreparedText>()
    const captionMap = new Map<string, PreparedText>()
    tiles.forEach((tile) => {
      if (tile.title) {
        titleMap.set(tile.id, prepare(tile.title, TITLE_FONT))
      }
      if (tile.caption) {
        captionMap.set(tile.id, prepare(tile.caption, CAPTION_FONT))
      }
    })
    setPreparedTitles(titleMap)
    setPreparedCaptions(captionMap)
  }, [tiles])

  // Track container width
  useEffect(() => {
    if (!containerRef.current) return
    
    const observer = new ResizeObserver((entries) => {
      setContainerWidth(entries[0].contentRect.width)
    })
    observer.observe(containerRef.current)
    return () => observer.disconnect()
  }, [])

  // Compute layout
  const { positions, totalHeight } = useMemo(() => {
    // Wait for text preparation if tiles have text content
    const hasTitles = tiles.some(t => t.title)
    const hasCaptions = tiles.some(t => t.caption)
    if ((hasTitles && preparedTitles.size === 0) || (hasCaptions && preparedCaptions.size === 0) || columnWidth === 0) {
      return { positions: [], totalHeight: 0 }
    }

    const textWidth = columnWidth - CARD_PADDING_X * 2
    const columnHeights = new Array(columnCount).fill(0)
    
    const positions = tiles.map((tile) => {
      // Image height based on aspect ratio
      const aspectRatio = tile.image_height / tile.image_width
      const imgH = columnWidth * aspectRatio

      // Title height
      let titleH = 0
      const preparedTitle = preparedTitles.get(tile.id)
      if (preparedTitle) {
        titleH = layout(preparedTitle, textWidth, TITLE_LINE_HEIGHT).height
      }

      // Caption height
      let captionH = 0
      const preparedCaption = preparedCaptions.get(tile.id)
      if (preparedCaption) {
        captionH = layout(preparedCaption, textWidth, CAPTION_LINE_HEIGHT).height
      }

      // Total height per spec:
      // imgH + (hasAnyText ? IMG_TEXT_GAP : 0) + titleH + (hasTitle && hasCaption ? TITLE_CAPTION_GAP : 0) + captionH + CARD_PADDING_Y * 2
      const hasTitle = titleH > 0
      const hasCaption = captionH > 0
      const hasAnyText = hasTitle || hasCaption
      const imgToTextGap = hasAnyText ? IMG_TEXT_GAP : 0
      const titleToCaptionGap = hasTitle && hasCaption ? TITLE_CAPTION_GAP : 0
      const cardH = imgH + imgToTextGap + titleH + titleToCaptionGap + captionH + CARD_PADDING_Y * 2

      // Find shortest column (standard masonry)
      const colIdx = columnHeights.indexOf(Math.min(...columnHeights))
      const x = colIdx * (columnWidth + COL_GAP)
      const y = columnHeights[colIdx]

      columnHeights[colIdx] += cardH + ROW_GAP

      return { x, y, width: columnWidth, height: cardH, tile }
    })

    return {
      positions,
      totalHeight: Math.max(...columnHeights) - ROW_GAP,
    }
  }, [tiles, columnWidth, columnCount, preparedTitles, preparedCaptions])

  if (positions.length === 0) {
    return (
      <div ref={containerRef} className="w-full min-h-[200px]">
        <div className="columns-2 md:columns-3 lg:columns-4 gap-4">
          {tiles.map((tile) => (
            <div key={tile.id} className="break-inside-avoid mb-4 animate-pulse">
              <div className="bg-gray-200 rounded-lg h-48" />
            </div>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div
      ref={containerRef}
      className="w-full relative"
      style={{ height: totalHeight }}
      role="list"
      aria-label="Board tiles"
    >
      {positions.map(({ x, y, width, height, tile }, index) => (
        <div
          key={tile.id}
          className="absolute group"
          style={{
            transform: `translate(${x}px, ${y}px)`,
            width,
            height,
          }}
          role="listitem"
        >
          {onTileClick ? (
            <button
              onClick={() => onTileClick(tile.id)}
              className="block h-full w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[--color-accent] focus-visible:ring-offset-2 rounded-lg"
              aria-label={tile.title || `Tile ${index + 1}`}
              data-testid={`tile-card-${tile.id}`}
            >
              <div className="rounded-lg border border-[--color-border] bg-[--color-bg-card] overflow-hidden hover:border-[--color-border-hover] hover:shadow-[--shadow-hover] transition-all h-full">
                <div className="relative">
                  {tile.thumbnailUrl ? (
                    <img
                      src={tile.thumbnailUrl}
                      alt={tile.title || ''}
                      className="w-full h-auto"
                      loading="lazy"
                    />
                  ) : (
                    <div className="w-full h-32 bg-[--color-bg] flex items-center justify-center" aria-hidden="true">
                      <span className="text-[--color-text-faint] text-sm">No image</span>
                    </div>
                  )}
                  {(tile.mediaCount ?? 1) > 1 && (
                    <CarouselBadge count={tile.mediaCount!} />
                  )}
                </div>
                {(tile.title || tile.caption) && (
                  <div className="p-3">
                    {tile.title && (
                      <p className="text-sm font-medium text-[--color-text-primary] line-clamp-2 break-all">{tile.title}</p>
                    )}
                    {tile.caption && (
                      <p className={`text-xs text-[--color-text-muted] line-clamp-2 ${tile.title ? 'mt-1' : ''}`}>
                        {tile.caption}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </button>
          ) : (
            <Link
              href={`${tileBasePath}?tile=${tile.id}`}
              className="block h-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[--color-accent] focus-visible:ring-offset-2 rounded-lg"
              aria-label={tile.title || `Tile ${index + 1}`}
              data-testid={`tile-card-${tile.id}`}
            >
              <div className="rounded-lg border border-[--color-border] bg-[--color-bg-card] overflow-hidden hover:border-[--color-border-hover] hover:shadow-[--shadow-hover] transition-all h-full">
                <div className="relative">
                  {tile.thumbnailUrl ? (
                    <img
                      src={tile.thumbnailUrl}
                      alt={tile.title || ''}
                      className="w-full h-auto"
                      loading="lazy"
                    />
                  ) : (
                    <div className="w-full h-32 bg-[--color-bg] flex items-center justify-center" aria-hidden="true">
                      <span className="text-[--color-text-faint] text-sm">No image</span>
                    </div>
                  )}
                  {(tile.mediaCount ?? 1) > 1 && (
                    <CarouselBadge count={tile.mediaCount!} />
                  )}
                </div>
                {(tile.title || tile.caption) && (
                  <div className="p-3">
                    {tile.title && (
                      <p className="text-sm font-medium text-[--color-text-primary] line-clamp-2 break-all">{tile.title}</p>
                    )}
                    {tile.caption && (
                      <p className={`text-xs text-[--color-text-muted] line-clamp-2 ${tile.title ? 'mt-1' : ''}`}>
                        {tile.caption}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </Link>
          )}
          {isOwner && (
            <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
              <TileMenu tileId={tile.id} currentBoardId={boardId} />
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
