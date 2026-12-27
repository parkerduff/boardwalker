'use client'

import { useRef, type ReactNode, type TouchEvent } from 'react'

interface LayoutSwipeProps {
  children: ReactNode
  onSelect: (layout: 'grid' | 'masonry') => void
}

// Wrap only the layout tabs and gallery. The viewer and board rail own their swipes.
export function LayoutSwipe({ children, onSelect }: LayoutSwipeProps) {
  const start = useRef<React.Touch | null>(null)

  function begin(event: TouchEvent) {
    const touch = event.touches[0]
    // Leave screen edges to browser history navigation.
    start.current = event.touches.length === 1 && touch.clientX > 24 &&
      touch.clientX < window.innerWidth - 24 ? touch : null
  }

  function finish(event: TouchEvent) {
    const origin = start.current
    start.current = null
    if (!origin || event.touches.length || (window.visualViewport?.scale ?? 1) > 1) return

    const end = event.changedTouches[0]
    const dx = end.clientX - origin.clientX
    const dy = end.clientY - origin.clientY
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5) return

    event.preventDefault()
    onSelect(dx < 0 ? 'masonry' : 'grid')
  }

  return (
    <div
      className="touch-pan-y touch-pinch-zoom"
      onTouchStart={begin}
      onTouchEnd={finish}
      onTouchCancel={() => { start.current = null }}
    >
      {children}
    </div>
  )
}
