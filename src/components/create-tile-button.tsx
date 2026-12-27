'use client'

/**
 * Create Tile Button
 *
 * Button that opens the Create Tile Wizard.
 */

import { useEffect, useState } from 'react'
import { useTilePicker } from './use-tile-picker'
import { CreateTileWizard } from './lazy-create-tile-wizard'

interface Board {
  id: string
  name: string
}

interface CreateTileButtonProps {
  preselectedBoardId?: string
}

export function CreateTileButton({ preselectedBoardId }: CreateTileButtonProps) {
  const picker = useTilePicker()
  const [boards, setBoards] = useState<Board[]>([])
  const [loading, setLoading] = useState(true)

  const selection = picker.selection
  useEffect(() => {
    if (!selection) {
      setLoading(true)
      return
    }
    const controller = new AbortController()
    fetch('/api/boards?filter=owned', { signal: controller.signal })
      .then(res => res.json())
      .then(result => setBoards(result.data || []))
      .catch(error => {
        if (!controller.signal.aborted) console.error('Failed to fetch boards:', error)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [selection])

  return (
    <>
      <button
        onClick={() => picker.open(preselectedBoardId)}
        disabled={!!selection}
        className="mobile-toolbar dock-picker inline-flex items-center gap-2 rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50 transition-colors"
        data-testid="tile-create-btn"
      >
        {selection && loading ? (
          <div className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent" />
        ) : (
          <svg className="size-6 md:size-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
        )}
        <span className="max-md:sr-only">Add<span className="md:hidden"> photo</span></span>
      </button>

      {selection && !loading && (
        <CreateTileWizard
          boards={boards}
          preselectedBoardId={preselectedBoardId}
          initialFile={selection.file}
          onClose={picker.close}
        />
      )}
    </>
  )
}
