'use client'

/**
 * Tile Detail Client Component
 * 
 * Handles inline editing of tile metadata (title, caption, notes).
 */

import { InlineEditable } from './inline-editable'

interface TileDetailClientProps {
  tileId: string
  title: string | null
  caption: string | null
  notes: string | null
  isOwner: boolean
}

export function TileDetailClient({
  tileId,
  title,
  caption,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  notes,
  isOwner,
}: TileDetailClientProps) {
  if (!isOwner) {
    // Read-only view for non-owners
    return (
      <>
        {title && <h1 className="text-2xl font-bold text-gray-900">{title}</h1>}
        {caption && <p className="text-gray-700">{caption}</p>}
      </>
    )
  }

  // Editable view for owners
  return (
    <div className="space-y-3">
      <InlineEditable
        tileId={tileId}
        field="title"
        value={title}
        placeholder="Add a title..."
        className="text-2xl font-bold text-gray-900"
      />
      <InlineEditable
        tileId={tileId}
        field="caption"
        value={caption}
        placeholder="Add a caption..."
        multiline
        className="text-gray-700"
      />
    </div>
  )
}

interface TileNotesClientProps {
  tileId: string
  notes: string | null
  isOwner: boolean
}

export function TileNotesClient({ tileId, notes, isOwner }: TileNotesClientProps) {
  if (!isOwner) return null

  return (
    <div className="border-t pt-4 mt-4">
      <h3 className="text-sm font-medium text-gray-500 mb-2">Notes (private)</h3>
      <InlineEditable
        tileId={tileId}
        field="notes"
        value={notes}
        placeholder="Add private notes..."
        multiline
        className="text-gray-700 whitespace-pre-wrap"
      />
    </div>
  )
}

interface TileSourceUrlClientProps {
  tileId: string
  sourceUrl: string | null
  isOwner: boolean
}

export function TileSourceUrlClient({ tileId, sourceUrl, isOwner }: TileSourceUrlClientProps) {
  // Non-owner: only show if there's a source URL
  if (!isOwner && !sourceUrl) return null

  return (
    <div className="border-t pt-4 mt-4">
      <h3 className="text-sm font-medium text-gray-500 mb-2">Source</h3>
      {isOwner ? (
        <InlineEditable
          tileId={tileId}
          field="source_url"
          value={sourceUrl}
          placeholder="Add source URL..."
          className="text-sm text-blue-600 break-all"
        />
      ) : (
        <a
          href={sourceUrl!}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm text-blue-600 hover:text-blue-800 break-all"
        >
          {sourceUrl}
        </a>
      )}
    </div>
  )
}
