'use client'

import { useState } from 'react'
import { setBoardCover } from './set-board-cover'

export function BoardCoverButton({ boardId, tileId }: { boardId: string; tileId: string }) {
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')

  async function save() {
    setStatus('saving')
    try {
      await setBoardCover(boardId, tileId)
      setStatus('saved')
    } catch {
      setStatus('error')
    }
  }

  return (
    <button
      type="button"
      onClick={save}
      disabled={status === 'saving' || status === 'saved'}
      aria-live="polite"
      className="mt-4 text-left text-sm font-medium text-teal-700 hover:underline disabled:no-underline"
    >
      {status === 'idle' && 'Set as board cover'}
      {status === 'saving' && 'Saving…'}
      {status === 'saved' && 'Board cover saved'}
      {status === 'error' && 'Couldn’t save cover. Try again'}
    </button>
  )
}
