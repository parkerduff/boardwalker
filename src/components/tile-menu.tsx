'use client'

import { usePersonalLibrary } from './library-mode'

/**
 * Tile Menu Component
 *
 * Dropdown menu for tile actions: add to board, view details, remove from board.
 */

import { useState, useEffect, useRef } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ImageActions } from './image-actions'
import { useToast } from './toast'
import { Spinner } from './ui/spinner'

interface Board {
  id: string
  name: string
}

interface TileMenuProps {
  tileId: string
  boardName?: string
  currentBoardId?: string
  onRemove?: () => void
  imageUrl?: string | null
  fullPageUrl?: string
  onDetails?: () => void
}

export function TileMenu({ tileId, boardName, currentBoardId, fullPageUrl, onRemove, onDetails, imageUrl }: TileMenuProps) {
  const personal = usePersonalLibrary()
  const router = useRouter()
  const { toast } = useToast()
  const menuRef = useRef<HTMLDivElement>(null)
  
  const [isOpen, setIsOpen] = useState(false)
  const [showAddToBoard, setShowAddToBoard] = useState(false)
  const [showDetails, setShowDetails] = useState(false)
  const [removing, setRemoving] = useState<(Board & { isLastBoard: boolean }) | null>(null)
  const [showSharePanel, setShowSharePanel] = useState(false)
  const [boards, setBoards] = useState<Board[]>([])
  const [tileBoards, setTileBoards] = useState<Array<Board & { owned: boolean }>>([])
  const [tileVisibility, setTileVisibility] = useState<'private' | 'public' | null>(null)
  const [tileDetails, setTileDetails] = useState<{
    title: string | null
    caption: string | null
    source_url: string | null
    created_at: string
    image: { width: number; height: number }
  } | null>(null)
  const [copied, setCopied] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [isLoadingData, setIsLoadingData] = useState(false)
  const [boardSearch, setBoardSearch] = useState('')

  // Close menu when clicking outside or pressing Escape
  useEffect(() => {
    if (!isOpen) return
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false)
        setShowAddToBoard(false)
        setShowDetails(false)
        setRemoving(null)
        setShowSharePanel(false)
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        menuRef.current?.querySelector('button')?.focus({ preventScroll: true })
        setIsOpen(false)
        setShowAddToBoard(false)
        setShowDetails(false)
        setRemoving(null)
        setShowSharePanel(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  // Deduplicate hover, focus and click. Reload on the next open so separate
  // menus in the grid and viewer see each other's changes.
  const loading = useRef(false)
  const preload = async () => {
    if (loading.current || isOpen) return
    loading.current = true
    setIsLoadingData(true)
    setTileVisibility(null)
    setTileDetails(null)
    setTileBoards([])
    try {
      await Promise.all([fetchBoards(), fetchTileDetails()])
    } finally {
      loading.current = false
      setIsLoadingData(false)
    }
  }

  const fetchBoards = async () => {
    try {
      const res = await fetch('/api/boards?filter=owned')
      if (res.ok) {
        const data = await res.json()
        setBoards(data.data || [])
      }
    } catch (err) {
      console.error('Failed to fetch boards:', err)
    }
  }

  const fetchTileDetails = async () => {
    try {
      const res = await fetch(`/api/tiles/${tileId}?metadata_only=true`)
      if (res.ok) {
        const data = await res.json()
        setTileDetails(data.data)
        setTileBoards(data.data.accessible_boards || [])
        setTileVisibility(data.data.visibility === 'public' ? 'public' : 'private')
      }
    } catch (err) {
      console.error('Failed to fetch tile details:', err)
    }
  }

  const handleOpenAddToBoard = () => {
    setShowAddToBoard(true)
    setShowDetails(false)
  }

  const handleOpenDetails = () => {
    setShowDetails(true)
    setShowAddToBoard(false)
    setShowSharePanel(false)
  }

  const handleOpenSharePanel = () => {
    setShowSharePanel(true)
    setShowAddToBoard(false)
    setShowDetails(false)
  }

  const handleToggleShare = async () => {
    if (tileVisibility === null) return
    const newVisibility = tileVisibility === 'public' ? 'private' : 'public'
    setIsLoading(true)
    try {
      const res = await fetch(`/api/tiles/${tileId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visibility: newVisibility }),
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error?.message || 'Failed to update')
      }

      setTileVisibility(newVisibility)
      toast({
        message: newVisibility === 'public' ? 'Tile is public' : 'Tile follows board access',
        type: 'success',
      })
    } catch (err) {
      toast({
        message: err instanceof Error ? err.message : 'Failed to update',
        type: 'error',
      })
    } finally {
      setIsLoading(false)
    }
  }

  const shareUrl = typeof window !== 'undefined' ? `${window.location.origin}/tiles/${tileId}` : ''

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      toast({ message: 'Link copied!', type: 'success' })
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast({ message: 'Failed to copy', type: 'error' })
    }
  }

  const handleAddToBoard = async (boardId: string) => {
    setIsLoading(true)
    try {
      const res = await fetch(`/api/boards/${boardId}/tiles`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tile_id: tileId }),
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error?.message || 'Failed to add to board')
      }

      const added = boards.find(board => board.id === boardId)
      if (added) setTileBoards(current => [...current, { ...added, owned: true }])
      toast({ message: 'Added to board!', type: 'success' })
      setIsOpen(false)
      setShowAddToBoard(false)
      router.refresh()
    } catch (err) {
      toast({
        message: err instanceof Error ? err.message : 'Failed to add',
        type: 'error',
      })
    } finally {
      setIsLoading(false)
    }
  }

  const handleRemoveFromBoard = async () => {
    if (!removing) return
    
    setIsLoading(true)
    try {
      const res = await fetch(`/api/boards/${removing.id}/tiles/${tileId}`, {
        method: 'DELETE',
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error?.message || 'Failed to remove')
      }

      toast({ message: 'Removed from board', type: 'success' })
      setIsOpen(false)
      setRemoving(null)
      setTileBoards(current => current.filter(board => board.id !== removing.id))
      if (removing.id === currentBoardId && onRemove) onRemove()
      else router.refresh()
    } catch (err) {
      toast({
        message: err instanceof Error ? err.message : 'Failed to remove',
        type: 'error',
      })
    } finally {
      setIsLoading(false)
    }
  }

  const handleDeleteTile = async () => {
    setIsLoading(true)
    try {
      const res = await fetch(`/api/tiles/${tileId}`, {
        method: 'DELETE',
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error?.message || 'Failed to delete')
      }

      toast({ message: 'Tile deleted', type: 'success' })
      setIsOpen(false)
      setRemoving(null)
      if (onRemove) onRemove()
      else router.refresh()
    } catch (err) {
      toast({
        message: err instanceof Error ? err.message : 'Failed to delete',
        type: 'error',
      })
    } finally {
      setIsLoading(false)
    }
  }

  const availableBoards = boards.filter(board =>
    board.id !== currentBoardId && !tileBoards.some(existing => existing.id === board.id)
  )
  // The board page already verified ownership. Metadata should never shift the main menu.
  const currentBoard = currentBoardId && boardName ? { id: currentBoardId, name: boardName } : null
  function confirmRemoval(board: Board) {
    // Late metadata must not move Delete under a pending Remove tap.
    setRemoving({ ...board, isLastBoard: tileBoards.length === 1 && tileBoards[0].id === board.id })
  }

  return (
    <div ref={menuRef} className="relative">
      <button
        aria-label={onDetails ? 'More' : 'Tile actions'}
        aria-expanded={isOpen}
        onMouseEnter={preload}
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          if (!isOpen) preload()
          setIsOpen(!isOpen)
          setShowAddToBoard(false)
          setShowDetails(false)
          setRemoving(null)
          setShowSharePanel(false)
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
          {removing ? (
            <div className="p-3">
              <p className="text-sm text-gray-700 mb-3">
                Remove this tile from <strong className="break-words">{removing.name}</strong>?
                {removing.isLastBoard && ' It will stay in your Library.'}
              </p>
              <div className="flex flex-col gap-2">
                <button
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    handleRemoveFromBoard()
                  }}
                  disabled={isLoading}
                  className="w-full px-3 py-1.5 text-sm bg-gray-100 hover:bg-gray-200 rounded text-gray-700 disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {isLoading && <Spinner className="w-3 h-3" />}
                  {isLoading ? 'Removing...' : 'Remove from board'}
                </button>
                {removing.isLastBoard && (
                  <button
                    onClick={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      handleDeleteTile()
                    }}
                    disabled={isLoading}
                    className="w-full px-3 py-1.5 text-sm hover:bg-red-50 rounded text-red-600 disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {isLoading && <Spinner className="w-3 h-3" />}
                    {isLoading ? 'Deleting...' : 'Delete tile'}
                  </button>
                )}
                <button
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    setRemoving(null)
                  }}
                  autoFocus
                  className="w-full px-3 py-1.5 text-sm text-gray-500 hover:text-gray-700"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : !showAddToBoard && !showDetails && !showSharePanel ? (
            <>
              {currentBoard && (
                <>
                  <button type="button" className="flex w-full items-center text-sm text-red-600 hover:bg-red-50"
                    onClick={event => {
                      event.preventDefault()
                      event.stopPropagation()
                      confirmRemoval(currentBoard)
                    }}>
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                      <circle cx="12" cy="12" r="9" /><path d="M8 12h8" />
                    </svg>
                    Remove from board
                  </button>
                  <hr />
                </>
              )}
              <button
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  handleOpenDetails()
                }}
                className="w-full flex items-center gap-2 px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100"
              >
                <svg aria-hidden="true" className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 4h16v16H4zM4 10h16M10 10v10" />
                </svg>
                {onDetails ? 'Boards & file info' : 'Details & boards'}
              </button>
              {fullPageUrl && (
                <Link href={fullPageUrl} className="flex items-center text-sm">
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65">
                    <path d="M13 4h7v7m0-7L10 14M9 5H4v15h15v-5" />
                  </svg>
                  View full page
                </Link>
              )}
              {onDetails && (
                <button className="w-full flex items-center text-sm hover:bg-gray-100" onClick={() => {
                  setIsOpen(false)
                  onDetails()
                }}>
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
                    <path d="M4 4h10M4 9h7M4 14h4M10 20l1-4 9-9 3 3-9 9z" />
                  </svg>
                  Edit details
                </button>
              )}
              {!personal && (
                <button
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    handleOpenSharePanel()
                  }}
                  className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 flex items-center gap-2"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
                  </svg>
                  Share tile
                  {tileVisibility !== null && tileVisibility === 'public' && (
                    <span className="ml-auto text-xs text-teal-600">On</span>
                  )}
                </button>
              )}
              {imageUrl && <ImageActions key={imageUrl} src={imageUrl} close={() => setIsOpen(false)} />}
              <button
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  handleOpenAddToBoard()
                }}
                className="w-full flex items-center gap-2 px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100"
              >
                <svg aria-hidden="true" className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12h14M12 5v14" />
                </svg>
                Add to board...
              </button>
            </>
          ) : showAddToBoard ? (
            <div className="max-h-72 flex flex-col">
              <div className="flex items-center gap-2 px-3 py-2 border-b">
                <button
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    setShowAddToBoard(false)
                    setBoardSearch('')
                  }}
                  aria-label="Back to tile actions" className="p-1 text-gray-400 hover:text-gray-600 rounded"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
                <span className="text-xs font-medium text-gray-500">Add to board</span>
              </div>
              <div className="px-3 py-2 border-b">
                <input
                  type="text"
                  placeholder="Search boards..."
                  value={boardSearch}
                  onChange={(e) => setBoardSearch(e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full px-2 py-1 text-sm border border-gray-200 rounded focus:outline-none focus:border-teal-500"
                  aria-label="Search boards"
                />
              </div>
              <div className="overflow-y-auto flex-1">
                {isLoadingData ? (
                  <div className="px-4 py-3 text-sm text-gray-500">Loading...</div>
                ) : availableBoards.length === 0 ? (
                  <div className="px-4 py-3 text-sm text-gray-500">No other boards</div>
                ) : (
                  availableBoards
                    .filter((b) => b.name.toLowerCase().includes(boardSearch.toLowerCase()))
                    .map((board) => (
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
            </div>
          ) : showSharePanel ? (
            <div className="p-3">
              <div className="flex items-center gap-2 mb-3">
                <button
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    setShowSharePanel(false)
                  }}
                  aria-label="Back to tile actions" className="p-1 text-gray-400 hover:text-gray-600 rounded"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
                <span className="text-xs font-medium text-gray-500">Share tile</span>
              </div>

              <label className="flex items-center justify-between cursor-pointer mb-3">
                <span className="text-sm text-gray-700">Make tile public</span>
                {tileVisibility === null ? (
                  <span className="inline-block h-5 w-9 bg-gray-200 rounded-full animate-pulse" />
                ) : (
                  <button
                    onClick={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      handleToggleShare()
                    }}
                    disabled={isLoading}
                    role="switch"
                    aria-checked={tileVisibility === 'public'}
                    className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                      tileVisibility === 'public' ? 'bg-teal-600' : 'bg-gray-200'
                    } ${isLoading ? 'opacity-50' : ''}`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        tileVisibility === 'public' ? 'translate-x-[18px]' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                )}
              </label>

              <p className="mb-2 text-xs text-stone-600">
                When off, board access still applies. A tile on any public board stays public.
              </p>
              {tileVisibility === 'public' && (
                <div className="space-y-2">
                  <p className="text-xs text-gray-500">
                    Anyone can view this tile at its normal URL.
                  </p>
                  <div className="flex gap-1">
                    <input
                      type="text"
                      aria-label="Tile link"
                      readOnly
                      value={shareUrl}
                      onClick={(e) => e.stopPropagation()}
                      className="flex-1 px-2 py-1 text-xs bg-gray-50 border border-gray-200 rounded truncate"
                    />
                    <button
                      onClick={(e) => {
                        e.preventDefault()
                        e.stopPropagation()
                        handleCopyLink()
                      }}
                      className="px-2 py-1 text-xs bg-teal-600 text-white rounded hover:bg-teal-700 transition-colors"
                    >
                      {copied ? 'Copied!' : 'Copy'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : showDetails ? (
            <div className="max-h-80 overflow-y-auto">
              <div className="flex items-center gap-2 px-3 py-2 border-b">
                <button
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    setShowDetails(false)
                  }}
                  aria-label="Back to tile actions" className="p-1 text-gray-400 hover:text-gray-600 rounded"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
                <span className="text-xs font-medium text-gray-500">{onDetails ? 'Boards & file info' : 'Details'}</span>
              </div>
              <div className="px-4 py-2 space-y-2 text-xs">
                {!onDetails && <div>
                  <span className="text-gray-500">Title:</span>{' '}
                  {tileDetails ? (
                    <span className="text-gray-900">{tileDetails.title || '—'}</span>
                  ) : (
                    <span className="inline-block w-20 h-3 bg-gray-200 rounded animate-pulse" />
                  )}
                </div>}
                <div>
                  <span className="text-gray-500">Dimensions:</span>{' '}
                  {tileDetails ? (
                    <span className="text-gray-900">{tileDetails.image.width} × {tileDetails.image.height}</span>
                  ) : (
                    <span className="inline-block w-16 h-3 bg-gray-200 rounded animate-pulse" />
                  )}
                </div>
                <div>
                  <span className="text-gray-500">Added:</span>{' '}
                  {tileDetails ? (
                    <span className="text-gray-900">{new Date(tileDetails.created_at).toLocaleDateString()}</span>
                  ) : (
                    <span className="inline-block w-16 h-3 bg-gray-200 rounded animate-pulse" />
                  )}
                </div>
                {!onDetails && tileDetails?.source_url && (
                  <div className="truncate">
                    <span className="text-gray-500">Source:</span>{' '}
                    <a
                      href={tileDetails.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-600 hover:underline"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {new URL(tileDetails.source_url).hostname}
                    </a>
                  </div>
                )}
                <div className="pt-2 border-t">
                  <span className="text-gray-500">On boards:</span>
                  {tileBoards.length > 0 ? (
                    <div className="mt-1">
                      {tileBoards.map(board => (
                        <div key={board.id} className="flex items-center gap-2">
                          <a href={`/boards/${board.id}`} onClick={e => e.stopPropagation()}
                            className="min-w-0 flex-1 py-3 break-words hover:underline">
                            {board.name}
                          </a>
                          {board.owned && (
                            <button type="button" aria-label={`Remove from board: ${board.name}`}
                              disabled={isLoading} onClick={() => confirmRemoval(board)}
                              className="min-h-11 px-2 text-red-600 rounded-lg hover:bg-red-50">
                              Remove
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : tileDetails ? (
                    <span className="text-gray-400 ml-1">None</span>
                  ) : (
                    <span className="inline-block w-24 h-3 bg-gray-200 rounded animate-pulse ml-1" />
                  )}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  )
}
