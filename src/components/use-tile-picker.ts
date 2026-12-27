'use client'

import { useState } from 'react'

export const acceptedImageTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp']

export function useTilePicker() {
  const [selection, setSelection] = useState<{ file?: File; boardId?: string } | null>(null)

  function open(boardId?: string) {
    if (!window.matchMedia('(width < 48rem)').matches) {
      setSelection({ boardId })
      return
    }

    // Safari requires opening the picker during the tap, before any async work.
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = acceptedImageTypes.join(',')
    input.onchange = () => {
      const file = input.files?.[0]
      if (file) setSelection({ file, boardId })
    }
    input.click()
  }

  return { selection, open, close: () => setSelection(null) }
}
