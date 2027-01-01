'use client'

import { useRef, useState } from 'react'

export const acceptedImageTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp']

export function useTilePicker() {
  const trigger = useRef<HTMLElement | null>(null)
  const [selection, setSelection] = useState<{ file?: File; boardId?: string } | null>(null)

  function open(boardId?: string) {
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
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

  // On a phone, open() goes straight to photos. A link needs the full screen.
  function openLink(boardId?: string) {
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setSelection({ boardId })
  }

  function close() {
    setSelection(null)
    // The Add button is disabled until the selection clears.
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }))
  }

  return { selection, open, openLink, close }
}
