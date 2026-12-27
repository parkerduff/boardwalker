'use client'

import { useEffect } from 'react'

// Dialogs can move focus programmatically after a tap. Keep that focus for
// accessibility and let the next keyboard interaction restore visible rings.
export function TouchFocus() {
  useEffect(() => {
    const root = document.documentElement
    function onPointerDown(event: PointerEvent) {
      root.toggleAttribute('data-touch', event.pointerType === 'touch')
    }
    function reset() {
      root.removeAttribute('data-touch')
    }

    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', reset, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', reset, true)
      reset()
    }
  }, [])

  return null
}
