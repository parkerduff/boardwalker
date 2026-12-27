'use client'

import { useState, useRef, useEffect } from 'react'
import { CreateTileWizard } from './lazy-create-tile-wizard'
import { CreateBoardModal } from './create-board-modal'

interface Board {
  id: string
  name: string
}

interface AddMenuProps {
  boards: Board[]
}

export function AddMenu({ boards }: AddMenuProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [showTileWizard, setShowTileWizard] = useState(false)
  const [showBoardModal, setShowBoardModal] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setIsOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  return (
    <>
      <div className="relative" ref={menuRef}>
        <button
          onClick={() => setIsOpen(!isOpen)}
          className="mobile-add text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 px-4 h-9 rounded-lg transition-colors flex items-center gap-1"
          data-testid="add-menu-button"
        >
          <span className="max-md:sr-only">+ Add</span>
          <span aria-hidden="true" className="md:hidden text-[30px] font-light leading-none">+</span>
          <svg className={`hidden md:block w-3 h-3 transition-transform ${isOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </button>

        {isOpen && (
          <div className="absolute right-0 mt-2 w-36 bg-white rounded-lg shadow-lg border border-gray-200 py-1 z-20">
            <button
              onClick={() => {
                setIsOpen(false)
                setShowBoardModal(true)
              }}
              className="block w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
            >
              New board
            </button>
            <button
              onClick={() => {
                setIsOpen(false)
                setShowTileWizard(true)
              }}
              className="block w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
            >
              New tile
            </button>
          </div>
        )}
      </div>

      {showBoardModal && (
        <CreateBoardModal onClose={() => setShowBoardModal(false)} />
      )}

      {showTileWizard && (
        <CreateTileWizard
          boards={boards}
          onClose={() => setShowTileWizard(false)}
        />
      )}
    </>
  )
}
