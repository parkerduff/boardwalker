'use client'

import { useState } from 'react'
import { BoardPicker } from './board-picker'

interface AddToBoardButtonProps {
  tileId: string
  excludeBoardIds?: string[]
}

export function AddToBoardButton({ tileId, excludeBoardIds = [] }: AddToBoardButtonProps) {
  const [isOpen, setIsOpen] = useState(false)
  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        className="inline-flex items-center justify-center size-11 rounded-full bg-gray-100 text-gray-500 hover:bg-gray-200 hover:text-gray-700 transition-colors"
        title="Add to board"
      >
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
        </svg>
      </button>

      {isOpen && <BoardPicker tileId={tileId} memberIds={excludeBoardIds} close={() => setIsOpen(false)} />}
    </>
  )
}
