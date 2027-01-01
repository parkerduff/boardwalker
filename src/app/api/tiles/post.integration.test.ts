import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import sharp from 'sharp'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/lib/db/client'
import { env } from '@/lib/env'
import { FetchError, fetchHtml, fetchImage, fetchJson } from '@/lib/ingest/streaming-fetch'
import { POST } from './route'

vi.mock('@/lib/ingest/streaming-fetch', async (load) => ({
  ...(await load<typeof import('@/lib/ingest/streaming-fetch')>()),
  fetchHtml: vi.fn(),
  fetchImage: vi.fn(),
  fetchJson: vi.fn(),
}))

const host = new URL(process.env.DATABASE_URL || 'postgres://unset').hostname

describe.skipIf(!['localhost', '127.0.0.1'].includes(host))('saving a post by link', () => {
  const owner_id = randomUUID()
  const board_id = randomUUID()
  const originalUser = env.TEST_USER_ID
  const url = 'https://www.instagram.com/p/Dhb1LBYjath/?igsh=abc'
  const media = 'https://scontent-iad3-1.cdninstagram.com/media/'
  const names = ['red', 'green', 'blue', 'yellow']

  beforeAll(async () => {
    env.TEST_USER_ID = owner_id
    await db.user.create({ data: { id: owner_id, email: owner_id + '@example.test' } })
    await db.board.create({ data: { id: board_id, owner_id, name: 'Posts' } })
  })

  afterAll(async () => {
    env.TEST_USER_ID = originalUser
    await db.tile.deleteMany({ where: { owner_id } })
    await db.user.deleteMany({ where: { id: owner_id } })
  })

  beforeEach(() => {
    const nodes = names.map((name) => ({ node: { is_video: false, display_url: `${media}${name}.jpg?oh=${randomUUID()}` } }))
    const context = { gql_data: { shortcode_media: { owner: { username: 'nasa' }, edge_sidecar_to_children: { edges: nodes } } } }
    vi.mocked(fetchHtml).mockReset().mockResolvedValue({
      html: `<script>handle({"contextJSON":${JSON.stringify(JSON.stringify(context))}})</script>`,
      finalUrl: url,
    })
    vi.mocked(fetchImage).mockReset().mockImplementation(async (src) => ({
      buffer: await sharp({
        create: { width: 200, height: 200, channels: 3, background: new URL(src).pathname.slice(7, -4) },
      }).png().toBuffer(),
      contentType: 'image/png',
      finalUrl: src,
    }))
  })

  async function save(body: object, key?: string) {
    const headers = new Headers({ 'Content-Type': 'application/json' })
    if (key) headers.set('Idempotency-Key', key)
    const response = await POST(new NextRequest('http://127.0.0.1/api/tiles', {
      method: 'POST', headers, body: JSON.stringify({ url, board_id, ...body }),
    }))
    return { status: response.status, ...(await response.json()) }
  }

  it('saves all four photos as one tile on the board by default', async () => {
    const before = await db.boardTile.count({ where: { board_id } })
    const { status, data, warnings } = await save({})
    expect(status).toBe(201)
    expect(warnings).toBeUndefined()
    expect(data).toHaveLength(1)
    expect(data[0]).toMatchObject({ media_count: 4, source_url: 'https://www.instagram.com/p/Dhb1LBYjath/' })
    expect(await db.boardTile.count({ where: { board_id } })).toBe(before + 1)
  })

  it('keeps the description sent with a post, page, image or list of photos', async () => {
    const caption = ' Curved oak shelf '
    vi.mocked(fetchHtml).mockImplementationOnce(async (finalUrl) => ({ html: '<img src="/media/red.jpg">', finalUrl }))
    for (const body of [
      { url: 'https://example.com/shelf' },
      { url: 'https://example.com/media/blue.jpg' },
      { url: 'https://x.com/a/status/1', image_urls: [`${media}red.jpg`] },
      {},
    ]) {
      expect((await save({ ...body, caption })).data[0].caption).toBe('Curved oak shelf')
    }
    expect((await save({ caption: 1 })).status).toBe(400)
  })

  it('saves one photo when asked', async () => {
    expect((await save({ multi: false })).data[0].media_count).toBe(1)
    const chosen = await save({ selected_image_url: media + 'blue.jpg?oh=earlier' })
    expect(chosen.data[0]).toMatchObject({ media_count: 1, metadata: { extracted_from: expect.stringContaining('/blue.jpg') } })
    expect((await save({ selected_image_url: media + 'other.jpg' })).status).toBe(400)
  })

  it('returns the same tile for a repeated or overlapping request with the same key', async () => {
    const before = await db.boardTile.count({ where: { board_id } })
    const key = randomUUID()
    const [first, second] = await Promise.all([save({}, key), save({}, key)])
    const third = await save({}, key)
    expect(first.status).toBe(201)
    expect(new Set([first, second, third].map(({ data }) => data[0].id)).size).toBe(1)
    expect(await db.boardTile.count({ where: { board_id } })).toBe(before + 1)

    expect((await save({ multi: false }, key)).data[0].id).not.toBe(first.data[0].id)
    await db.tile.update({ where: { id: first.data[0].id }, data: { deleted_at: new Date() } })
    expect((await save({}, key)).status).toBe(409)
  })

  it('reports photos it could not save, including on a retry', async () => {
    const image = vi.mocked(fetchImage).getMockImplementation()!
    vi.mocked(fetchImage).mockImplementation(async (src) => {
      if (src.includes('green')) throw new FetchError('HTTP error: 404', 'HTTP_ERROR')
      return image(src)
    })
    const key = randomUUID()
    for (const result of [await save({}, key), await save({}, key)]) {
      expect(result.data[0].media_count).toBe(3)
      expect(result.warnings).toEqual(['1 photo could not be saved'])
    }
  })

  it('follows a share link that redirects to a post', async () => {
    vi.mocked(fetchHtml).mockResolvedValueOnce({ html: '<img src="/logo.png">', finalUrl: url })
    expect((await save({ url: 'https://www.instagram.com/share/p/abcde/' })).data[0].media_count).toBe(4)
  })

  it('saves every photo of an X post by link, and explains when it cannot be read', async () => {
    vi.mocked(fetchJson).mockResolvedValueOnce(JSON.stringify({
      code: 200,
      status: {
        type: 'status', id: '123', author: { screen_name: 'nasa' },
        media: { photos: names.map((name) => ({ type: 'photo', url: `https://pbs.twimg.com/media/${name}.jpg` })) },
      },
    }))
    const url = 'https://x.com/nasa/status/123?s=46'
    const saved = await save({ url })
    expect(saved.status).toBe(201)
    expect(saved.data).toHaveLength(1)
    expect(saved.data[0]).toMatchObject({ media_count: 4, source_url: 'https://x.com/nasa/status/123' })

    vi.mocked(fetchJson).mockRejectedValueOnce(new FetchError('HTTP error: 403', 'HTTP_ERROR'))
    const { status, error } = await save({ url })
    expect(status).toBe(400)
    expect(error).toMatchObject({ code: 'POST_UNAVAILABLE', message: expect.stringContaining('Could not read this X post') })
  })

  it('saves the photos a client found on an open X post without fetching the post', async () => {
    const x = { url: 'https://x.com/nasa/status/123/photo/2?s=46', image_urls: names.map((name) => `${media}${name}.jpg`) }
    const key = randomUUID()
    const first = await save(x, key)
    expect(first.status).toBe(201)
    expect(first.data[0]).toMatchObject({ media_count: 4, source_url: 'https://x.com/nasa/status/123' })
    expect((await save(x, key)).data[0].id).toBe(first.data[0].id)
    expect(fetchHtml).not.toHaveBeenCalled()

    expect((await save({ ...x, image_urls: [] })).error.message).toBe('No photos were found on the page')
    for (const body of [
      { ...x, image_urls: 'photo' },
      { ...x, image_urls: [1] },
      { ...x, image_urls: Array(21).fill(x.image_urls[0]) },
      { ...x, multi: true },
    ]) {
      expect((await save(body)).status).toBe(400)
    }
  })

  it('still saves only the main image of any other page', async () => {
    vi.mocked(fetchHtml).mockResolvedValue({
      html: '<img src="/media/red.jpg"><img src="/media/green.jpg">',
      finalUrl: 'https://example.com/post',
    })
    expect((await save({ url: 'https://example.com/post' })).data[0].media_count).toBe(1)
  })
})
