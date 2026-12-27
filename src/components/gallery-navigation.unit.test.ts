import { describe, expect, it } from 'vitest'
import { destination, swipeAction, swipeAxis } from './gallery-navigation'
import { masonryStyles } from './masonry-grid'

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

it('reserves each image ratio before its signed cover arrives', () => {
  expect(masonryStyles([0.5, 1, 2])).toMatchObject([
    { '--ratio': 2 }, { '--ratio': 1 }, { '--ratio': 0.5 },
  ])
})
