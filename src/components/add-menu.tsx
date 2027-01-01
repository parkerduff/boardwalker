'use client'

import { useState, useRef, useEffect } from 'react'
import Link from '@/components/pending-link'
import { TitlePreference } from './gallery-preferences'
import { useTilePicker } from './use-tile-picker'
import { CreateTileWizard } from './lazy-create-tile-wizard'
import { CreateBoardModal } from './create-board-modal'

interface Board {
  id: string
  name: string
}

interface AddMenuProps {
  boards: Board[]
  hasBoards: boolean
}

export function AddMenu({ boards, hasBoards }: AddMenuProps) {
  const [isOpen, setIsOpen] = useState(false)
  const picker = useTilePicker()
  const [boardOpener, setBoardOpener] = useState<'dock' | 'menu' | null>(null)
  const dock = useRef<HTMLButtonElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false)
        menuRef.current?.querySelector('button')?.focus()
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  return (
    <>
      <button ref={dock} aria-label={hasBoards ? 'Add photo' : 'Create your first board'}
        className="dock-picker mobile-toolbar md:hidden"
        onClick={() => hasBoards ? picker.open() : setBoardOpener('dock')}>
        <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M12 4v16M4 12h16" />
        </svg>
      </button>
      <div className="relative" ref={menuRef}>
        <button
          ref={trigger}
          aria-expanded={isOpen}
          onClick={() => setIsOpen(!isOpen)}
          className="mobile-toolbar max-md:size-11 justify-center text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 md:px-4 h-9 rounded-lg transition-colors flex items-center gap-1"
          data-testid="add-menu-button"
        >
          <span className="md:hidden sr-only">Library options</span>
          <svg className="md:hidden" width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" />
          </svg>
          <span className="hidden md:inline">+ Add</span>
          <svg className={`hidden md:block w-3 h-3 transition-transform ${isOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </button>

        {isOpen && (
          <div className="tile-actions absolute right-0 mt-2 max-h-[70dvh] overflow-auto z-30">
            <button
              onClick={() => {
                setIsOpen(false)
                setBoardOpener('menu')
              }}
              className="block w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
            >
              New board
            </button>
            <button
              onClick={() => {
                setIsOpen(false)
                picker.open()
              }}
              className="hidden md:block w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
            >
              New tile
            </button>
            <button
              onClick={() => {
                setIsOpen(false)
                if (hasBoards) picker.openLink()
                else setBoardOpener('menu')
              }}
              className="block w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
            >
              Save from link
            </button>
            <TitlePreference onSelect={() => setIsOpen(false)} />
            <Link href="/settings" className="md:hidden">Settings</Link>
            <Link href="/trash" className="md:hidden">Trash</Link>
          </div>
        )}
      </div>

      {boardOpener && (
        <CreateBoardModal returnFocus={boardOpener === 'dock' ? dock : trigger} onClose={() => setBoardOpener(null)} />
      )}

      {picker.selection && (
        <CreateTileWizard
          boards={boards}
          initialFile={picker.selection.file}
          onClose={picker.close}
        />
      )}
    </>
  )
}
