'use client'

/**
 * Create Tile Button
 *
 * Button that opens the Create Tile Wizard.
 */

import { useTilePicker } from './use-tile-picker'
import { CreateTileWizard } from './lazy-create-tile-wizard'

interface CreateTileButtonProps {
  preselectedBoardId?: string
}

export function CreateTileButton({ preselectedBoardId }: CreateTileButtonProps) {
  const picker = useTilePicker()
  const selection = picker.selection

  return (
    <>
      <button
        onClick={() => picker.open(preselectedBoardId)}
        disabled={!!selection}
        className="mobile-toolbar dock-picker inline-flex items-center gap-2 rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50 transition-colors"
        data-testid="tile-create-btn"
      >
        <svg className="size-6 md:size-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
        </svg>
        <span className="max-md:sr-only">Add<span className="md:hidden"> photo</span></span>
      </button>

      {selection && (
        <CreateTileWizard
          boards={[]}
          preselectedBoardId={preselectedBoardId}
          initialFile={selection.file}
          onClose={picker.close}
        />
      )}
    </>
  )
}
