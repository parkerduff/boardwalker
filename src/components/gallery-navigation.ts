export function swipeAxis(dx: number, dy: number) {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return null
  if (Math.abs(dx) > 1.35 * Math.abs(dy)) return 'horizontal'
  if (Math.abs(dy) > 1.35 * Math.abs(dx)) return 'vertical'
  return null
}

export function swipeAction(axis: ReturnType<typeof swipeAxis>, dx: number, dy: number) {
  if (!axis || swipeAxis(dx, dy) !== axis) return null
  if (axis === 'vertical') return Math.abs(dy) < 42 ? null : dy < 0 ? 'ArrowDown' : 'ArrowUp'
  return Math.abs(dx) < 42 ? null : dx < 0 ? 'ArrowRight' : 'ArrowLeft'
}

export function destination(key: string, tile: number, tiles: number, photo: number, photos: number) {
  switch (key) {
    case 'ArrowLeft': return photo > 0 ? { photo: photo - 1 } : null
    case 'ArrowRight': return photo + 1 < photos ? { photo: photo + 1 } : null
    case 'ArrowUp': return tile > 0 ? { tile: tile - 1 } : null
    case 'ArrowDown': return tile + 1 < tiles ? { tile: tile + 1 } : null
    default: return null
  }
}
