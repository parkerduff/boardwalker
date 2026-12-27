import { getTileMediaItems } from '@/lib/dto/tile-serializers'
import type { BoardTileModel } from './board-service'

// Only resolve albums belonging to this already-authorized board page. Never
// use a query parameter as a media or tile lookup key.
export async function boardEntry(rows: BoardTileModel[], selected?: string, photo?: string) {
  const tile = selected && rows.find(row => row.tile.id === selected)?.tile
  if (!tile) return
  if (photo && (tile._count?.media ?? 1) > 1) {
    const media = await getTileMediaItems(tile.id)
    if (media.length) {
      const index = Math.max(0, media.findIndex(item => item.id === photo))
      return { id: tile.id, media, index }
    }
  }
  return { id: tile.id }
}

export type BoardEntry = NonNullable<Awaited<ReturnType<typeof boardEntry>>>
