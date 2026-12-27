'use client'

/**
 * Tile Viewer Menu Component
 * 
 * Dropdown menu for non-owners viewing public tiles.
 * Actions: Copy link, Download, Add to my board.
 */

import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { useToast } from './toast'
import { Spinner } from './ui/spinner'

interface Board {
  id: string
  name: string
}

interface TileViewerMenuProps {
  onDetails?: () => void
  tileId: string
  imageUrl?: string | null
  boardPath?: string // If provided and starts with /b/, copy board URL with ?tile= instead of /tiles/
}

export function TileViewerMenu({ tileId, imageUrl, boardPath, onDetails }: TileViewerMenuProps) {
  const router = useRouter()
  const { toast } = useToast()
  const menuRef = useRef<HTMLDivElement>(null)
  
  const [isOpen, setIsOpen] = useState(false)
  const [showAddToBoard, setShowAddToBoard] = useState(false)
  const [boards, setBoards] = useState<Board[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [isLoadingBoards, setIsLoadingBoards] = useState(false)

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

  const fetchBoards = useCallback(async () => {
    if (boards.length > 0) return
    setIsLoadingBoards(true)
    try {
      const res = await fetch('/api/boards?filter=owned')
      if (res.status === 401) {
        // Not logged in - redirect to login
        setIsOpen(false)
        setShowAddToBoard(false)
        router.push('/login?redirect=' + encodeURIComponent(window.location.pathname))
        return
      }
      if (res.ok) {
        const data = await res.json()
        setBoards(data.data || [])
      }
    } catch (err) {
      console.error('Failed to fetch boards:', err)
    } finally {
      setIsLoadingBoards(false)
    }
  }, [boards.length, router])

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

  const handleDownload = async () => {
    if (!imageUrl) {
      toast({ message: 'No image to download', type: 'error' })
      return
    }
    
    try {
      const res = await fetch(imageUrl)
      if (!res.ok) throw new Error('Download failed')
      const blob = await res.blob()
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `tile-${tileId}.${blob.type.split('/')[1] || 'jpg'}`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      window.URL.revokeObjectURL(url)
      toast({ message: 'Download started', type: 'success' })
      setIsOpen(false)
    } catch {
      toast({ message: 'Failed to download', type: 'error' })
    }
  }

  const handleAddToBoard = async (boardId: string) => {
    setIsLoading(true)
    try {
      // Use copy endpoint - creates a full duplicate owned by current user.
      // If viewing via a share token, pass it so the server can verify access.
      const shareToken = boardPath?.startsWith('/b/') ? boardPath.slice(3) : undefined
      const res = await fetch('/api/tiles/copy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tile_id: tileId, board_id: boardId, ...(shareToken && { share_token: shareToken }) }),
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error?.message || 'Failed to save to board')
      }

      toast({ message: 'Saved to your board!', type: 'success' })
      setIsOpen(false)
      setShowAddToBoard(false)
      router.refresh()
    } catch (err) {
      toast({
        message: err instanceof Error ? err.message : 'Failed to save',
        type: 'error',
      })
    } finally {
      setIsLoading(false)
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

      {isOpen && (
        <div className="tile-actions absolute right-0 top-full mt-1 z-50 w-48 bg-white rounded-lg shadow-xl py-1 max-h-[70dvh] overflow-y-auto overscroll-contain">
          {!showAddToBoard ? (
            <>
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
              <button
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  handleDownload()
                }}
                className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 flex items-center gap-2"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                Download
              </button>
              <button
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  setShowAddToBoard(true)
                  fetchBoards()
                }}
                className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 flex items-center gap-2"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                Save to my board
              </button>
            </>
          ) : (
            <div className="max-h-64 overflow-y-auto">
              <div className="flex items-center gap-2 px-3 py-2 border-b">
                <button
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    setShowAddToBoard(false)
                  }}
                  aria-label="Back to tile actions"
                  className="p-2 text-gray-500 hover:text-gray-600 rounded"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
                <span className="text-xs font-medium text-gray-500">Save to board</span>
              </div>
              {isLoadingBoards ? (
                <div className="px-4 py-3 text-sm text-gray-500 flex items-center gap-2">
                  <Spinner className="w-4 h-4" />
                  Loading...
                </div>
              ) : boards.length === 0 ? (
                <div className="px-4 py-3 text-sm text-gray-500">
                  No boards yet. Create one first!
                </div>
              ) : (
                boards.map((board) => (
                  <button
                    key={board.id}
                    onClick={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      handleAddToBoard(board.id)
                    }}
                    disabled={isLoading}
                    className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 disabled:opacity-50"
                  >
                    {board.name}
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
