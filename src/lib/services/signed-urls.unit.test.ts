import { beforeEach, expect, it, vi } from 'vitest'
import { galleryTiles } from './gallery-tiles'
import { signAssets } from './signed-urls'

const { sign, write } = vi.hoisted(() => ({ sign: vi.fn(), write: vi.fn() }))
vi.mock('@/lib/adapters', () => ({ getStorageAdapter: () => ({ getSignedUrls: sign }) }))
vi.mock('@/lib/db/client', () => ({ db: { $executeRaw: write } }))

function tile(index: number) {
  const id = String(index)
  const asset = {
    id, width: 300, height: 400 + index,
    image_sizes: { thumbnail: 't' + id, display: 'd' + id, original: 'o' + id },
    signed_urls: null,
    signed_urls_expire_at: null,
  }
  return { id, title: null, notes: 'private', caption: null, source_url: null, cover_media: { asset } }
}

const signed = (paths: string[]) => new Map(paths.map(path => [path, 'signed:' + path]))

beforeEach(() => {
  write.mockReset()
  sign.mockReset().mockImplementation(async (_, paths) => signed(paths))
})

it('streams the first eight without waiting for the last cover and preserves order', async () => {
  const tiles = Array.from({ length: 50 }, (_, i) => tile(i))
  let finish!: () => void
  sign.mockImplementation(async (_, paths: string[]) => {
    if (paths.includes('t49')) await new Promise<void>(resolve => { finish = resolve })
    return signed(paths)
  })
  const page = await galleryTiles(tiles, Promise.resolve(false))
  expect(sign.mock.calls.map(([, paths]) => paths.length)).toEqual([24, 126])
  expect(page.tiles.map(t => t.id)).toEqual(tiles.map(t => t.id))
  expect(page.tiles.every(t => t.notes === null)).toBe(true)
  expect(page.tiles[7].thumbnailUrl).toBe('signed:t7')
  expect(page.tiles[49]).toMatchObject({ thumbnailUrl: null, image_height: 449 })
  expect(write).toHaveBeenCalledTimes(1)
  finish()
  expect(await page.tiles[49].pending).toEqual({ thumbnailUrl: 'signed:t49', displayUrl: 'signed:d49' })
  expect(write).toHaveBeenCalledTimes(2)
})

it('prioritizes direct links and deduplicates shared assets across the split', async () => {
  const tiles = Array.from({ length: 10 }, (_, i) => tile(i))
  tiles[8].cover_media = tiles[0].cover_media
  const page = await galleryTiles(tiles, true, '9')
  expect(sign).toHaveBeenCalledTimes(1)
  expect(sign.mock.calls[0][1]).toHaveLength(27)
  expect(page.tiles[8].thumbnailUrl).toBe('signed:t0')
  expect(page.tiles[9]).toMatchObject({ displayUrl: 'signed:d9', notes: 'private' })
})

it('reuses complete warm bundles and refreshes incomplete or near-expiry URLs', async () => {
  const asset = {
    ...tile(1).cover_media.asset,
    signed_urls: { thumbnail: 'thumb', original: 'orig', display: 'display' },
    signed_urls_expire_at: new Date(Date.now() + 3600000),
  }
  expect((await signAssets([asset])).get(asset.id)).toEqual(asset.signed_urls)
  expect(sign).not.toHaveBeenCalled()
  expect(write).not.toHaveBeenCalled()
  await signAssets([{ ...asset, signed_urls_expire_at: new Date(Date.now() + 300000) }])
  await signAssets([{ ...asset, signed_urls: { thumbnail: 'thumb', original: 'orig' } }])
  expect(sign).toHaveBeenCalledTimes(2)
  expect(sign).toHaveBeenCalledWith('tiles', ['t1', 'd1', 'o1'], 3600)
})

it('keeps failed slots and writes only complete bundles, including animated originals', async () => {
  sign.mockResolvedValue(signed(['t1', 'o1', 't2', 'o2']))
  const animation = tile(2)
  const page = await galleryTiles([tile(1), {
    ...animation,
    cover_media: { asset: { ...animation.cover_media.asset, image_sizes: { thumbnail: 't2', original: 'o2' } } },
  }], false)
  expect(page.tiles[0]).toMatchObject({ id: '1', thumbnailUrl: null })
  expect(page.tiles[1].displayUrl).toBe('signed:o2')
  expect(JSON.parse(write.mock.calls[0][2])).toEqual([
    { id: '2', bundle: { thumbnail: 'signed:t2', original: 'signed:o2' } },
  ])
})

it('still returns signed images on cache write failure', async () => {
  write.mockRejectedValueOnce(new Error('cache unavailable'))
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    const page = await galleryTiles([tile(1)], false)
    expect(page.tiles[0].thumbnailUrl).toBe('signed:t1')
  } finally {
    log.mockRestore()
  }
})
