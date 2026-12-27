import { it, expect, vi } from 'vitest'
import sharp from 'sharp'
import { createTileFromUrl } from './tile-service'

const events = vi.hoisted(() => [] as string[])
vi.mock('@/lib/adapters', () => ({ getStorageAdapter: () => ({ verifyFiles: vi.fn() }) }))
vi.mock('@/lib/db/client', () => ({
  db: {
    board: { findUnique: async () => ({ owner_id: 'owner' }) },
    mediaAsset: {
      findFirst: async () => {
        events.push('asset')
        return { id: 'existing', image_sizes: { thumbnail: 'thumb.webp', original: 'image.png' } }
      },
    },
    $transaction: async () => { throw new Error('reached tile creation') },
  },
}))
vi.mock('@/lib/ingest/streaming-fetch', () => ({
  fetchHtml: async () => ({
    finalUrl: 'https://example.com/gallery',
    html: Array.from({ length: 21 }, (_, i) => '<img src="/photo-' + i + '.png">').join(''),
  }),
  fetchImage: async () => {
    events.push('fetch')
    const buffer = await sharp({ create: { width: 120, height: 120, channels: 3, background: 'red' } }).png().toBuffer()
    return { buffer, contentType: 'image/png' }
  },
}))

it('processes each source before fetching the next and stops after twenty', async () => {
  await expect(createTileFromUrl({
    url: 'https://example.com/gallery', userId: 'owner', boardId: 'board', multi: true,
  })).rejects.toThrow('reached tile creation')
  expect(events).toEqual(Array.from({ length: 20 }, () => ['fetch', 'asset']).flat())
})
