import { describe, expect, it } from 'vitest'
import { canWarmPhoto, destination, initialImageStatus, swipeAction, swipeAxis, viewerImage } from './gallery-navigation'
import { masonryStyles } from './masonry-grid'

it('only warms full photos on known fast links without data saving', () => {
  expect(canWarmPhoto()).toBe(false)
  expect(canWarmPhoto({ downlink: 1.6 })).toBe(false)
  expect(canWarmPhoto({ downlink: 10, saveData: true })).toBe(false)
  expect(canWarmPhoto({ downlink: 5 })).toBe(true)
})

it('ignores short drags for prefetch even if they could become flicks', () => {
  for (const delta of [27, 28, 29, -29, 93]) {
    expect(swipeAction('vertical', 0, delta, 800, 0)).toBeNull()
  }
  expect(swipeAction('vertical', 0, -94, 800, 0)).toBe('ArrowDown')
})

function swipeKey(dx: number, dy: number) {
  return swipeAction(swipeAxis(dx, dy), dx, dy, 400, 0)
}

describe('gallery gestures', () => {
  it('routes horizontal movement to photos and vertical movement to tiles', () => {
    expect(destination(swipeKey(-80, 12)!, 2, 4, 1, 3)).toEqual({ photo: 2 })
    expect(destination(swipeKey(80, 12)!, 2, 4, 1, 3)).toEqual({ photo: 0 })
    expect(destination(swipeKey(12, -80)!, 2, 4, 1, 3)).toEqual({ tile: 3 })
    expect(destination(swipeKey(12, 80)!, 2, 4, 1, 3)).toEqual({ tile: 1 })
  })

  it('never dismisses on vertical swipes or switches axes mid-gesture', () => {
    expect(swipeKey(0, 71)).toBeNull()
    expect(swipeKey(0, 72)).toBe('ArrowUp')
    expect(swipeKey(0, 500)).toBe('ArrowUp')
    expect(swipeKey(0, -500)).toBe('ArrowDown')
    expect(swipeAction('horizontal', 30, 210, 400, 0)).toBeNull()
  })

  it('accepts short flicks only in the release direction and caps distance on large screens', () => {
    expect(swipeAction('vertical', 0, -28, 800, -0.6)).toBe('ArrowDown')
    expect(swipeAction('vertical', 0, -28, 800, 0.6)).toBeNull()
    expect(swipeAction('horizontal', 27, 0, 400, 1)).toBeNull()
    expect(swipeAction('vertical', 0, 94, 800, 0)).toBe('ArrowUp')
  })

  it('ignores taps, diagonals and endpoints without switching axes', () => {
    expect(swipeKey(20, 0)).toBeNull()
    expect(swipeKey(80, -75)).toBeNull()
    expect(destination('ArrowRight', 1, 4, 0, 1)).toBeNull()
    expect(destination('ArrowRight', 1, 4, 2, 3)).toBeNull()
    expect(destination('ArrowLeft', 1, 4, 0, 3)).toBeNull()
    expect(destination(swipeKey(0, 160)!, 0, 4, 1, 3)).toBeNull()
    expect(destination(swipeKey(0, -160)!, 3, 4, 1, 3)).toBeNull()
  })
})

it('stacks in the shortest column with room for optional titles', () => {
  const ratios = [2, 0.5, 1, 1]
  expect(masonryStyles(ratios)[2]).toMatchObject({
    '--phone': 2, '--phone-top': 'calc(50% + 1 * var(--gallery-gap))', '--wide': 3, '--desktop': 3,
  })
  expect(masonryStyles(ratios)[3]).toMatchObject({
    '--phone': 2, '--phone-top': 'calc(150% + 2 * var(--gallery-gap))', '--wide': 2, '--desktop': 4,
  })
})

describe('viewer image lifecycle', () => {
  it('shows a thumbnail through an album drag without starting a speculative full download', () => {
    const incoming = viewerImage(initialImageStatus(false, true), false)
    expect(incoming).toMatchObject({ showPreview: true, request: false, retry: false })
    expect(viewerImage(incoming.status, true)).toMatchObject({
      status: 'loading', request: true, showPreview: true,
    })
    expect(initialImageStatus(true, true)).toBe('loading')
  })

  it('keeps the preview on failure until explicit retry or a new selection', () => {
    const failed = viewerImage('error', true)
    expect(failed).toEqual({ status: 'error', request: false, showPreview: true, retry: true })
    expect(viewerImage(failed.status, true)).toEqual(failed)
    const away = viewerImage(failed.status, false)
    expect(away).toEqual({ status: 'retry', request: false, showPreview: true, retry: false })
    expect(viewerImage(away.status, true)).toEqual(viewerImage('loading', true))
  })

  it('retains in-flight and decoded images across swipes and hides only a replaced preview', () => {
    for (const active of [false, true]) {
      expect(viewerImage('loading', active)).toEqual({
        status: 'loading', request: true, showPreview: true, retry: false,
      })
      expect(viewerImage('loaded', active)).toEqual({
        status: 'loaded', request: true, showPreview: false, retry: false,
      })
    }
  })

  it('starts a single photo on approach and keeps its request through cancellation', () => {
    const idle = initialImageStatus(false, true)
    expect(viewerImage(idle, false).request).toBe(false)
    const drag = viewerImage(idle, false, true)
    expect(drag).toMatchObject({ request: true, showPreview: true })
    expect(viewerImage(drag.status, false)).toEqual(drag)
    expect(viewerImage(drag.status, true)).toEqual(drag)
  })

  it('loads a missing preview fallback and never loops on an offscreen error', () => {
    expect(initialImageStatus(false, false)).toBe('loading')
    const failed = viewerImage('error', false)
    expect(viewerImage(failed.status, false, true).request).toBe(false)
    expect(viewerImage(failed.status, true).request).toBe(true)
  })
})

it('reserves each image ratio before its signed cover arrives', () => {
  expect(masonryStyles([0.5, 1, 2])).toMatchObject([
    { '--ratio': 2 }, { '--ratio': 1 }, { '--ratio': 0.5 },
  ])
})
