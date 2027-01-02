'use client'

/**
 * Tile Viewer Menu Component
 * 
 * Dropdown menu for non-owners viewing public tiles.
 * Actions: Copy link, Download, Add to my board.
 */

import { useState, useEffect, useRef } from 'react'
import { ImageActions } from './image-actions'
import { useToast } from './toast'
import { BoardPicker } from './board-picker'

interface TileViewerMenuProps {
  onDetails?: () => void
  tileId: string
  imageUrl?: string | null
  /** Set for the board's owner, who can take anyone's tile off the board. */
  boardId?: string
  onRemove?: () => void
  boardPath?: string // If provided and starts with /b/, copy board URL with ?tile= instead of /tiles/
}

export function TileViewerMenu({ tileId, imageUrl, boardPath, onDetails, boardId, onRemove }: TileViewerMenuProps) {
  const { toast } = useToast()
  const menuRef = useRef<HTMLDivElement>(null)
  
  const [isOpen, setIsOpen] = useState(false)
  const [showAddToBoard, setShowAddToBoard] = useState(false)
  const [removing, setRemoving] = useState(false)

  async function removeFromBoard() {
    setRemoving(true)
    const response = await fetch(`/api/boards/${boardId}/tiles/${tileId}`, { method: 'DELETE' }).catch(() => null)
    setRemoving(false)
    if (!response?.ok) return toast({ message: 'Could not remove the tile', type: 'error' })
    toast({ message: 'Removed from board', type: 'success' })
    setIsOpen(false)
    onRemove?.()
  }

  useEffect(() => {
    if (!isOpen) return
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false)
        setShowAddToBoard(false)
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        menuRef.current?.querySelector('button')?.focus({ preventScroll: true })
        setIsOpen(false)
        setShowAddToBoard(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  const handleCopyLink = async () => {
    // For shared boards (/b/token), copy board URL with tile param
    // For regular boards or tiles, copy tile URL
    let url: string
    if (boardPath && boardPath.startsWith('/b/')) {
      url = `${window.location.origin}${boardPath}?tile=${tileId}`
    } else {
      url = `${window.location.origin}/tiles/${tileId}`
    }
    try {
      await navigator.clipboard.writeText(url)
      toast({ message: 'Link copied!', type: 'success' })
      setIsOpen(false)
    } catch {
      toast({ message: 'Failed to copy', type: 'error' })
    }
  }

  return (
    <div ref={menuRef} className="relative">
      <button
        aria-label={onDetails ? 'More' : 'Tile actions'}
        aria-expanded={isOpen}
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setIsOpen(!isOpen)
          setShowAddToBoard(false)
        }}
        className="p-3 md:p-1.5 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors"
      >
        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
          <circle cx="6" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="18" cy="12" r="2" />
        </svg>
      </button>

      {isOpen && showAddToBoard && (
        <BoardPicker tileId={tileId} copy boardPath={boardPath}
          close={saved => {
            setShowAddToBoard(false)
            if (saved) setIsOpen(false)
          }} />
      )}
      {isOpen && !showAddToBoard && (
        <div className="tile-actions absolute right-0 top-full mt-1 z-50 w-48 bg-white rounded-lg shadow-xl py-1 max-h-[70dvh] overflow-y-auto overscroll-contain">
          {onDetails && (
            <button className="w-full flex items-center text-sm hover:bg-gray-100" onClick={() => {
              setIsOpen(false)
              onDetails()
            }}>
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
                <path d="M4 4h10M4 9h7M4 14h4M10 20l1-4 9-9 3 3-9 9z" />
              </svg>
              Photo details
            </button>
          )}
          <button
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
              handleCopyLink()
            }}
            className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 flex items-center gap-2"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
            Copy link
          </button>
          {imageUrl && <ImageActions key={imageUrl} src={imageUrl} close={() => setIsOpen(false)} />}
          <button
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
              setShowAddToBoard(true)
            }}
            className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 flex items-center gap-2"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            Save a copy
          </button>
          {boardId && (
            <button type="button" disabled={removing} onClick={event => {
              event.preventDefault()
              event.stopPropagation()
              removeFromBoard()
            }} className="w-full flex items-center px-4 py-2 text-left text-sm text-red-600 hover:bg-red-50 disabled:opacity-50">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                <circle cx="12" cy="12" r="9" /><path d="M8 12h8" />
              </svg>
              {removing ? 'Removing…' : 'Remove from board'}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
