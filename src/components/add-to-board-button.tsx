'use client'

/**
 * Add to Board Button
 * 
 * Small + button that opens a modal overlay to add a tile to a board.
 */

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useToast } from './toast'
import { Spinner } from './ui/spinner'

interface Board {
  id: string
  name: string
}

interface AddToBoardButtonProps {
  tileId: string
  excludeBoardIds?: string[]
}

export function AddToBoardButton({ tileId, excludeBoardIds = [] }: AddToBoardButtonProps) {
  const router = useRouter()
  const { toast } = useToast()
  
  const [isOpen, setIsOpen] = useState(false)
  const [boards, setBoards] = useState<Board[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [isLoadingBoards, setIsLoadingBoards] = useState(false)
  const [search, setSearch] = useState('')

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden'
      fetchBoards()
    } else {
      document.body.style.overflow = ''
    }
    return () => {
      document.body.style.overflow = ''
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false)
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen])

  const fetchBoards = async () => {
    if (boards.length > 0) return
    setIsLoadingBoards(true)
    try {
      const res = await fetch('/api/boards?filter=owned')
      if (res.ok) {
        const data = await res.json()
        setBoards(data.data || [])
      }
    } catch (err) {
      console.error('Failed to fetch boards:', err)
    } finally {
      setIsLoadingBoards(false)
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

      toast({ message: 'Added to board!', type: 'success' })
      setIsOpen(false)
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

  const availableBoards = boards.filter(b => !excludeBoardIds.includes(b.id))

  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-gray-100 text-gray-500 hover:bg-gray-200 hover:text-gray-700 transition-colors"
        title="Add to board"
      >
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
        </svg>
      </button>

      {isOpen && (
        <div 
          className="sheet-overlay fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsOpen(false)
          }}
        >
          <div className="mobile-sheet bg-white rounded-lg shadow-xl w-full max-w-sm overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b">
              <h2 className="text-lg font-medium text-gray-900">Add to board</h2>
              <button
                onClick={() => {
                  setIsOpen(false)
                  setSearch('')
                }}
                aria-label="Close" className="size-11 grid place-items-center text-gray-500 rounded-full"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="px-4 py-3 border-b">
              <input
                type="text"
                placeholder="Search boards..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-teal-500"
                autoFocus
              />
            </div>
            <div className="max-h-64 overflow-y-auto">
              {isLoadingBoards ? (
                <div className="px-4 py-8 text-center text-gray-500 flex flex-col items-center gap-2">
                  <Spinner className="w-6 h-6" />
                  Loading boards...
                </div>
              ) : availableBoards.length === 0 ? (
                <div className="px-4 py-8 text-center text-gray-500">
                  {boards.length === 0 ? 'No boards yet. Create one first!' : 'Already on all your boards'}
                </div>
              ) : (
                <div className="py-1">
                  {availableBoards
                    .filter((b) => b.name.toLowerCase().includes(search.toLowerCase()))
                    .map((board) => (
                      <button
                        key={board.id}
                        onClick={() => handleAddToBoard(board.id)}
                        disabled={isLoading}
                        className="w-full px-4 py-2.5 text-left text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                      >
                        {board.name}
                      </button>
                    ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
