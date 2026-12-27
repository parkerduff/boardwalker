'use client'

/**
 * Create Tile Button
 *
 * Button that opens the Create Tile Wizard.
 */

import { useState } from 'react'
import { CreateTileWizard } from './lazy-create-tile-wizard'

interface Board {
  id: string
  name: string
}

interface CreateTileButtonProps {
  preselectedBoardId?: string
}

export function CreateTileButton({ preselectedBoardId }: CreateTileButtonProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [boards, setBoards] = useState<Board[]>([])
  const [loading, setLoading] = useState(false)

  const fetchBoards = async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/boards?filter=owned')
      if (res.ok) {
        const data = await res.json()
        setBoards(data.data || [])
      }
    } catch (err) {
      console.error('Failed to fetch boards:', err)
    } finally {
      setLoading(false)
    }
  }

  const handleOpen = async () => {
    await fetchBoards()
    setIsOpen(true)
  }

  return (
    <>
      <button
        onClick={handleOpen}
        disabled={loading}
        className="mobile-add inline-flex items-center gap-2 rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50 transition-colors"
        data-testid="tile-create-btn"
      >
        {loading ? (
          <div className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent" />
        ) : (
          <svg className="size-6 md:size-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
        )}
        <span className="max-md:sr-only">Add</span>
      </button>

      {isOpen && (
        <CreateTileWizard
          boards={boards}
          preselectedBoardId={preselectedBoardId}
          onClose={() => setIsOpen(false)}
        />
      )}
    </>
  )
}
