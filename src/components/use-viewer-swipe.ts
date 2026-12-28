import { useLayoutEffect, useRef, useState } from 'react'
import { canWarmPhoto, swipeAction, swipeAxis, type LinkEstimate } from './gallery-navigation'

interface Drag {
  x: number
  y: number
  time: number
  axis: ReturnType<typeof swipeAxis>
  reduced: boolean
  offset: number
  delta: number
  approached?: boolean
  velocity: number
}

function translate(axis: Drag['axis'], distance: number) {
  return axis === 'horizontal' ? `translateX(${distance}px)` : `translateY(${distance}px)`
}

function sample(start: Drag, delta: number, time: number) {
  const elapsed = time - start.time
  if (elapsed > 0 && (delta !== start.delta || elapsed > 65)) {
    start.velocity = elapsed > 100 ? 0 : (delta - start.delta) / elapsed
    start.time = time
    start.delta = delta
  }
}

export function useViewerSwipe(position: string, move: (key: string) => boolean, onHold: () => void) {
  const [approach, setApproach] = useState<string | null>(null)
  const holdTimer = useRef<number | undefined>(undefined)
  const strip = useRef<HTMLDivElement>(null)
  const progress = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const animation = useRef<Animation | null>(null)
  const pending = useRef<Drag | null>(null)

  function settle(start: Drag, committed = false) {
    const track = strip.current
    if (!track) return
    track.style.transform = ''
    const bars = progress.current
    if (bars) {
      delete bars.dataset.dragging
      bars.style.removeProperty('--toward-next')
      bars.style.removeProperty('--toward-prev')
    }
    if (!start.offset || start.reduced) return
    animation.current = track.animate([
      { transform: translate(start.axis, start.offset) },
      { transform: 'none' },
    ], { duration: Math.max(105, (committed ? 205 : 155) - Math.abs(start.velocity) * 48), easing: 'cubic-bezier(.2,.65,.35,1)' })
  }

  useLayoutEffect(() => {
    const start = pending.current
    pending.current = null
    if (start) settle(start, true)
    return () => {
      window.clearTimeout(holdTimer.current)
      animation.current?.cancel()
      drag.current = null
    }
  }, [position])

  function cancel() {
    window.clearTimeout(holdTimer.current)
    if (drag.current) settle(drag.current)
    drag.current = null
    setApproach(null)
  }

  return { strip, progress, approach, handlers: {
    onTouchStart(event: React.TouchEvent<HTMLElement>) {
      if (event.touches.length !== 1) {
        cancel()
        return
      }
      window.clearTimeout(holdTimer.current)
      animation.current?.cancel()
      const touch = event.touches[0]
      if ((event.target as Element).matches('img[data-active-photo]')) {
        holdTimer.current = window.setTimeout(() => {
          drag.current = null
          onHold()
        }, 450)
      }
      drag.current = {
        x: touch.clientX, y: touch.clientY, axis: null,
        time: event.timeStamp, velocity: 0, offset: 0, delta: 0,
        reduced: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      }
    },
    onTouchMove(event: React.TouchEvent<HTMLElement>) {
      const start = drag.current
      const track = strip.current
      if (!start || !track || event.touches.length !== 1) return
      const touch = event.touches[0]
      const dy = touch.clientY - start.y
      const dx = touch.clientX - start.x
      if (Math.hypot(dx, dy) >= 10) window.clearTimeout(holdTimer.current)
      if ((window.visualViewport?.scale ?? 1) > 1.01) return
      start.axis ??= swipeAxis(dx, dy)
      if (!start.axis) return
      const horizontal = start.axis === 'horizontal'
      const delta = horizontal ? dx : dy
      sample(start, delta, event.timeStamp)
      const edge = horizontal ? (dx < 0 ? 'right' : 'left') : (dy < 0 ? 'down' : 'up')
      const limit = horizontal ? track.clientWidth : track.clientHeight
      const adjacent = track.querySelector(`[data-slide="${edge}"]`)
      // Use the distance threshold, not a potential flick that can still stop.
      if (!horizontal && adjacent && !start.approached && swipeAction(start.axis, dx, dy, limit, 0)) {
        start.approached = true
        const { connection } = navigator as Navigator & { connection?: LinkEstimate }
        if (canWarmPhoto(connection)) setApproach(edge)
      }
      if (start.reduced) return
      if (horizontal && progress.current) {
        const fraction = adjacent ? Math.min(1, Math.abs(delta) / limit) : 0
        progress.current.dataset.dragging = 'true'
        progress.current.style.setProperty('--toward-next', String(dx < 0 ? fraction : 0))
        progress.current.style.setProperty('--toward-prev', String(dx > 0 ? fraction : 0))
      }
      const offset = adjacent
        ? Math.sign(delta) * Math.min(limit, Math.abs(delta))
        : 22 * Math.tanh(delta / 185)
      start.offset = offset
      track.style.transform = translate(start.axis, offset)
    },
    onTouchCancel: cancel,
    onTouchEnd(event: React.TouchEvent<HTMLElement>) {
      window.clearTimeout(holdTimer.current)
      const start = drag.current
      const track = strip.current
      if (!start || !track || event.touches.length || (window.visualViewport?.scale ?? 1) > 1.01) {
        cancel()
        return
      }
      const end = event.changedTouches[0]
      const dx = end.clientX - start.x
      const dy = end.clientY - start.y
      start.axis ??= swipeAxis(dx, dy)
      const horizontal = start.axis === 'horizontal'
      const span = horizontal ? track.clientWidth : track.clientHeight
      sample(start, horizontal ? dx : dy, event.timeStamp)
      const action = swipeAction(start.axis, dx, dy, span, start.velocity)
      drag.current = null
      setApproach(null)
      // Mobile Chromium can omit the click for a tap immediately after a swipe.
      const thumbnail = (event.target as Element).closest<HTMLButtonElement>('button[data-thumbnail]')
      if (thumbnail && !start.axis && Math.hypot(dx, dy) < 10) {
        event.preventDefault()
        thumbnail.focus({ preventScroll: true })
        thumbnail.click()
        return
      }
      // A swipe starting on a thumbnail must not also activate its button.
      if (start.axis && event.cancelable) event.preventDefault()
      if (action && move(action)) {
        // Once the destination renders at center, continue from its last dragged position.
        start.offset -= Math.sign(horizontal ? dx : dy) * span
        pending.current = start
      } else {
        settle(start)
      }
    },
  } }
}
