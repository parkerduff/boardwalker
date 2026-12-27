'use client'

import { useRef, useState, useEffect, type ReactNode, type TouchEvent } from 'react'

type Layout = 'grid' | 'masonry'

interface LayoutSwipeProps {
  layout: Layout
  onSelect: (layout: Layout) => void
  tabs: (select: (layout: Layout) => void) => ReactNode
  children: (mode: Layout) => ReactNode
}

const duration = 210
const dragThreshold = 8

// Only mount the neighboring gallery while paging. Both panels share one
// transform so the seam stays under the finger even when their heights differ.
export function LayoutSwipe({ layout, onSelect, tabs, children }: LayoutSwipeProps) {
  const start = useRef<React.Touch | null>(null)
  const sample = useRef({ x: 0, time: 0, velocity: 0 })
  const track = useRef<HTMLDivElement>(null)
  const timer = useRef<number | undefined>(undefined)
  const [paging, setPaging] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  useEffect(() => {
    const pager = root.current
    if (!pager) return
    // React's passive touchmove listener cannot cancel browser history swipes.
    function claimHorizontalDrag(event: globalThis.TouchEvent) {
      const origin = start.current
      if (!origin || event.touches.length !== 1 || !event.cancelable) return
      const dx = Math.abs(event.touches[0].clientX - origin.clientX)
      const dy = Math.abs(event.touches[0].clientY - origin.clientY)
      if (dx >= dragThreshold && dx >= dy * 1.5) event.preventDefault()
    }
    pager.addEventListener('touchmove', claimHorizontalDrag, { passive: false })
    return () => pager.removeEventListener('touchmove', claimHorizontalDrag)
  }, [])

  function settle(next: Layout) {
    start.current = null
    const element = root.current
    if (!element) return
    window.clearTimeout(timer.current)
    delete element.dataset.dragging
    element.style.removeProperty('--drag')
    const animate = window.matchMedia('(width < 48rem) and (prefers-reduced-motion: no-preference)').matches
    setPaging(animate)
    if (animate) timer.current = window.setTimeout(() => setPaging(false), duration + 40)
    onSelect(next)
  }

  function begin(event: TouchEvent<HTMLDivElement>) {
    const touch = event.touches[0]
    if (event.touches.length !== 1 || (window.visualViewport?.scale ?? 1) > 1) {
      if (start.current) settle(layout)
      return
    }
    sample.current = { x: touch.clientX, time: event.timeStamp, velocity: 0 }
    // Leave screen edges to browser history navigation.
    start.current = touch.clientX > 24 && touch.clientX < window.innerWidth - 24 ? touch : null
  }

  function move(event: TouchEvent<HTMLDivElement>) {
    const origin = start.current
    if (!origin) return
    const element = event.currentTarget
    const dx = event.touches[0].clientX - origin.clientX
    const dy = event.touches[0].clientY - origin.clientY
    if (!element.dataset.dragging) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < dragThreshold) return
      if (Math.abs(dx) < Math.abs(dy) * 1.5) {
        start.current = null
        return
      }
      window.clearTimeout(timer.current)
      element.dataset.dragging = 'true'
      setPaging(window.matchMedia('(width < 48rem)').matches)
    }
    const x = event.touches[0].clientX
    const elapsed = event.timeStamp - sample.current.time
    if (elapsed > 0) {
      sample.current = { x, time: event.timeStamp, velocity: (x - sample.current.x) / elapsed }
    }
    const width = track.current?.clientWidth || element.clientWidth
    const offset = (layout === 'grid' ? 0 : 1) - dx / width
    element.style.setProperty('--drag', String(Math.min(1, Math.max(0, offset))))
  }

  function finish(event: TouchEvent<HTMLDivElement>) {
    const origin = start.current
    if (!origin) return
    start.current = null
    const end = event.changedTouches[0]
    const dx = end.clientX - origin.clientX
    const dy = end.clientY - origin.clientY
    // A held drag settles on the nearest page. Only a recent flick can
    // advance early, and reversing the flick can cancel a long drag.
    const width = track.current?.clientWidth || event.currentTarget.clientWidth
    const elapsed = event.timeStamp - sample.current.time
    const lastDelta = end.clientX - sample.current.x
    let velocity = 0
    if (elapsed < 80) {
      // Some browsers only report the final displacement on touchend.
      velocity = elapsed > 0 && lastDelta !== 0 ? lastDelta / elapsed : sample.current.velocity
    }
    const flick = Math.abs(velocity) > 0.5
    const advance = flick ? dx * velocity > 0 : Math.abs(dx) >= width / 2
    if (!advance || Math.abs(dx) < 32 || Math.abs(dx) < Math.abs(dy) * 1.5) {
      if (event.currentTarget.dataset.dragging) settle(layout)
      return
    }
    event.preventDefault()
    settle(dx < 0 ? 'masonry' : 'grid')
  }

  return (
    <div
      ref={root}
      className="layout-pager"
      data-layout={layout}
      data-paging={paging || undefined}
      onTouchStart={begin}
      onTouchMove={move}
      onTouchEnd={finish}
      onTouchCancel={() => { if (start.current) settle(layout) }}
    >
      {tabs(settle)}
      <div className="max-md:-mx-4 max-md:overflow-clip">
        <div ref={track} className="layout-track grid grid-cols-1 items-start">
          {(['grid', 'masonry'] as const).map(mode => (
            <div
              // Keep the server-rendered images mounted when restoring a saved layout.
              key={mode === layout ? 'active' : 'preview'}
              inert={layout !== mode}
              className="col-start-1 row-start-1 min-w-0 max-md:px-4"
            >
              {(layout === mode || paging) && children(mode)}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
