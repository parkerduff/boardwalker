export function swipeAxis(dx: number, dy: number) {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return null
  if (Math.abs(dx) > 1.3 * Math.abs(dy)) return 'horizontal'
  if (Math.abs(dy) > 1.3 * Math.abs(dx)) return 'vertical'
  return null
}

export interface LinkEstimate {
  downlink?: number
  saveData?: boolean
}

// Only speculate with a positive bandwidth signal. Unknown links wait for selection.
export function canWarmPhoto(connection?: LinkEstimate) {
  return !connection?.saveData && (connection?.downlink ?? 0) >= 5
}

export function swipeAction(axis: ReturnType<typeof swipeAxis>, dx: number, dy: number, span: number, velocity: number) {
  if (!axis || swipeAxis(dx, dy) !== axis) return null
  const delta = axis === 'vertical' ? dy : dx
  const flick = Math.abs(delta) >= 28 && Math.sign(delta) * velocity > 0.5
  if (!flick && Math.abs(delta) < Math.min(94, span * 0.18)) return null
  if (axis === 'vertical') return dy < 0 ? 'ArrowDown' : 'ArrowUp'
  return dx < 0 ? 'ArrowRight' : 'ArrowLeft'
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

export type ImageStatus = 'retry' | 'waiting' | 'loading' | 'loaded' | 'error'

export function initialImageStatus(active: boolean, defer: boolean): ImageStatus {
  return active || !defer ? 'loading' : 'waiting'
}

export function viewerImage(status: ImageStatus, active: boolean, approaching = false) {
  if (status === 'waiting' && (active || approaching)) status = 'loading'
  // A held drag must not restart a failed download. Retry on selection only.
  if (status === 'error' && !active) status = 'retry'
  if (status === 'retry' && active) status = 'loading'
  return {
    status,
    request: status === 'loading' || status === 'loaded',
    showPreview: status !== 'loaded',
    retry: status === 'error',
  }
}
