import { describe, expect, it } from 'vitest'
import { destination, swipeAction, swipeAxis } from './gallery-navigation'
import { masonryStyles } from './masonry-grid'

function swipeKey(dx: number, dy: number) {
  return swipeAction(swipeAxis(dx, dy), dx, dy)
}

describe('gallery gestures', () => {
  it('routes horizontal movement to photos and vertical movement to tiles', () => {
    expect(destination(swipeKey(-80, 12)!, 2, 4, 1, 3)).toEqual({ photo: 2 })
    expect(destination(swipeKey(80, 12)!, 2, 4, 1, 3)).toEqual({ photo: 0 })
    expect(destination(swipeKey(12, 80)!, 2, 4, 1, 3)).toEqual({ tile: 3 })
    expect(destination(swipeKey(12, -80)!, 2, 4, 1, 3)).toEqual({ tile: 1 })
  })

  it('never dismisses on vertical swipes or switches axes mid-gesture', () => {
    expect(swipeKey(0, 41)).toBeNull()
    expect(swipeKey(0, 42)).toBe('ArrowDown')
    expect(swipeKey(0, 500)).toBe('ArrowDown')
    expect(swipeKey(0, -500)).toBe('ArrowUp')
    expect(swipeAction('horizontal', 30, 210)).toBeNull()
  })

  it('ignores taps, diagonals and endpoints without switching axes', () => {
    expect(swipeKey(20, 0)).toBeNull()
    expect(swipeKey(80, -75)).toBeNull()
    expect(destination('ArrowRight', 1, 4, 0, 1)).toBeNull()
    expect(destination('ArrowRight', 1, 4, 2, 3)).toBeNull()
    expect(destination('ArrowLeft', 1, 4, 0, 3)).toBeNull()
    expect(destination(swipeKey(0, -160)!, 0, 4, 1, 3)).toBeNull()
    expect(destination(swipeKey(0, 160)!, 3, 4, 1, 3)).toBeNull()
  })
})

it('stacks in the shortest column with room for optional titles', () => {
  const ratios = [2, 0.5, 1, 1]
  expect(masonryStyles(ratios, false)[2]).toMatchObject({
    '--phone': 2, '--phone-top': 'calc(50% + 0.375rem)', '--wide': 3, '--desktop': 3,
  })
  expect(masonryStyles(ratios, true)[3]).toMatchObject({
    '--phone': 2, '--phone-top': 'calc(150% + 3.75rem)', '--wide': 2, '--desktop': 4,
  })
})
