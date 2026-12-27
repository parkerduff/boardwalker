'use client'

import { createContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useSearchParams } from 'next/navigation'
import type { BoardEntry } from '@/lib/services/board-entry'

export const BoardEntryContext = createContext<{
  entry?: BoardEntry
  returnUrl: string
  reveal: () => void
} | null>(null)

// The first dismissal is one-way. Back/Forward and later taps keep the
// mounted grid, its scroll position and the ordinary opener behavior.
export function BoardPhotoEntry({ entry, path, children }: {
  entry?: BoardEntry
  path: string
  children: ReactNode
}) {
  const [initial] = useState(entry)
  const [closed, setClosed] = useState(false)
  const params = useSearchParams()
  if (!initial) return children

  const back = new URLSearchParams(params)
  back.delete('tile')
  back.delete('photo')
  const returnUrl = path + (back.size ? '?' + back : '')

  const reveal = () => {
    const card = document.querySelector<HTMLElement>(`[data-tile-id="${CSS.escape(initial.id)}"]`)
    card?.focus({ preventScroll: true })
    card?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    setClosed(true)
  }

  return (
    <BoardEntryContext.Provider value={{ entry: closed ? undefined : initial, returnUrl, reveal }}>
      {children}
    </BoardEntryContext.Provider>
  )
}

// Native lazy loading can queue the whole board on a slow phone. Start
// around the restored position, not the first row of a long board.
export function ReturningCover({ children }: { children: ReactNode }) {
  const marker = useRef<HTMLSpanElement>(null)
  const [visible, setVisible] = useState(false)
  useLayoutEffect(() => {
    if (!marker.current || !window.IntersectionObserver) {
      setVisible(true)
      return
    }
    const observer = new IntersectionObserver(([item]) => {
      if (!item.isIntersecting) return
      observer.disconnect()
      setVisible(true)
    })
    observer.observe(marker.current)
    return () => observer.disconnect()
  }, [])
  return visible ? children : <span ref={marker} className="block size-full" />
}
