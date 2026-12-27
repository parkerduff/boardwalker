import { expect, it, vi } from 'vitest'
import { getTileMediaItems } from '@/lib/dto/tile-serializers'
import { boardEntry } from './board-entry'
import type { BoardTileModel } from './board-service'

vi.mock('@/lib/dto/tile-serializers', () => ({
  getTileMediaItems: vi.fn(async () => [{ id: 'cover' }, { id: 'second' }]),
}))

const rows = [
  { tile: { id: 'single', _count: { media: 1 } } },
  { tile: { id: 'album', _count: { media: 2 } } },
] as BoardTileModel[]

it('only resolves explicit album photos on the authorized page', async () => {
  vi.mocked(getTileMediaItems).mockClear()
  expect(await boardEntry(rows)).toBeUndefined()
  expect(await boardEntry(rows, 'elsewhere', 'second')).toBeUndefined()
  expect(await boardEntry(rows, 'single', 'second')).toEqual({ id: 'single' })
  expect(await boardEntry(rows, 'album')).toEqual({ id: 'album' })
  expect(getTileMediaItems).not.toHaveBeenCalled()

  expect(await boardEntry(rows, 'album', 'second')).toMatchObject({ id: 'album', index: 1 })
  expect(getTileMediaItems).toHaveBeenCalledWith('album')
  expect(await boardEntry(rows, 'album', 'missing')).toMatchObject({ index: 0 })
})
