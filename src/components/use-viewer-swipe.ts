import { useLayoutEffect, useRef } from 'react'
import { swipeAction, swipeAxis } from './gallery-navigation'

interface Drag {
  x: number
  y: number
  time: number
  axis: ReturnType<typeof swipeAxis>
  reduced: boolean
  offset: number
  velocity: number
}

function translate(axis: Drag['axis'], distance: number) {
  return axis === 'horizontal' ? `translateX(${distance}px)` : `translateY(${distance}px)`
}

export function useViewerSwipe(position: string, move: (key: string) => boolean) {
  const strip = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const animation = useRef<Animation | null>(null)
  const pending = useRef<Drag | null>(null)

  function settle(start: Drag) {
    const track = strip.current
    if (!track) return
    track.style.transform = ''
    if (!start.offset || start.reduced) return
    animation.current = track.animate([
      { transform: translate(start.axis, start.offset) },
      { transform: 'none' },
    ], { duration: Math.max(90, 170 - Math.abs(start.velocity) * 50), easing: 'ease-out' })
  }

  useLayoutEffect(() => {
    const start = pending.current
    pending.current = null
    if (start) settle(start)
    return () => {
      animation.current?.cancel()
      drag.current = null
    }
  }, [position])

  function cancel() {
    if (drag.current) settle(drag.current)
    drag.current = null
  }

  return { strip, handlers: {
    onTouchStart(event: React.TouchEvent<HTMLElement>) {
      if (event.touches.length !== 1 || (window.visualViewport?.scale ?? 1) > 1.01) {
        cancel()
        return
      }
      animation.current?.cancel()
      const touch = event.touches[0]
      drag.current = {
        x: touch.clientX, y: touch.clientY, axis: null,
        time: event.timeStamp, velocity: 0, offset: 0,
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
      start.axis ??= swipeAxis(dx, dy)
      if (!start.axis || start.reduced) return
      const horizontal = start.axis === 'horizontal'
      const delta = horizontal ? dx : dy
      const edge = horizontal ? (dx < 0 ? 'right' : 'left') : (dy < 0 ? 'down' : 'up')
      const limit = horizontal ? track.clientWidth : track.clientHeight
      const offset = track.querySelector(`[data-slide="${edge}"]`)
        ? Math.sign(delta) * Math.min(limit, Math.abs(delta))
        : 36 * Math.tanh(delta / 160)
      start.velocity = (offset - start.offset) / Math.max(1, event.timeStamp - start.time)
      start.time = event.timeStamp
      start.offset = offset
      track.style.transform = translate(start.axis, offset)
    },
    onTouchCancel: cancel,
    onTouchEnd(event: React.TouchEvent<HTMLElement>) {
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
      const action = swipeAction(start.axis, dx, dy)
      drag.current = null
      if (event.timeStamp - start.time > 100) start.velocity = 0
      // A swipe starting on a thumbnail must not also activate its button.
      if (action && event.cancelable) event.preventDefault()
      if (action && move(action)) {
        // Once the destination renders at center, continue from its last dragged position.
        const horizontal = start.axis === 'horizontal'
        start.offset -= horizontal ? Math.sign(dx) * track.clientWidth : Math.sign(dy) * track.clientHeight
        pending.current = start
      } else {
        settle(start)
      }
    },
  } }
}
