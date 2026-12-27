import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { getStorageAdapter } from '@/lib/adapters'
import { db } from '@/lib/db/client'
import { env } from '@/lib/env'
import { createApiKey } from '@/lib/services/apikey-service'
import { POST } from './route'

const host = new URL(process.env.DATABASE_URL || 'postgres://unset').hostname

describe.skipIf(!['localhost', '127.0.0.1'].includes(host))('multipart Save retries', () => {
  const owner_id = randomUUID()
  const other = randomUUID()
  const board_id = randomUUID()
  const foreign = randomUUID()
  const originalUser = env.TEST_USER_ID

  beforeAll(async () => {
    env.TEST_USER_ID = owner_id
    await db.user.createMany({
      data: [owner_id, other].map((id) => ({ id, email: id + '@example.test' })),
    })
    await db.board.createMany({
      data: [
        { id: board_id, owner_id, name: 'Photos' },
        { id: foreign, owner_id: other, name: 'Private' },
      ],
    })
  })

  afterAll(async () => {
    env.TEST_USER_ID = originalUser
    vi.restoreAllMocks()
    await db.tile.deleteMany({ where: { owner_id } })
    await db.user.deleteMany({ where: { id: { in: [owner_id, other] } } })
  })

  async function photo(background: string) {
    const png = await sharp({ create: { width: 256, height: 256, channels: 3, background } })
      .png()
      .toBuffer()
    return new File([new Uint8Array(png)], 'photo.png', { type: 'image/png' })
  }

  function save(file: File, key?: string, board = board_id, bearer?: string) {
    const body = new FormData()
    body.append('file', file)
    body.append('board_id', board)
    const headers = new Headers()
    if (key) headers.set('Idempotency-Key', key)
    if (bearer) headers.set('Authorization', 'Bearer ' + bearer)
    return POST(
      new NextRequest('http://127.0.0.1/api/tiles', {
        method: 'POST',
        body,
        headers,
      })
    )
  }

  async function quota() {
    return (await db.user.findUniqueOrThrow({ where: { id: owner_id } })).storage_used
  }

  it('returns the committed tile after losing a response without another storage write', async () => {
    const file = await photo('red')
    const key = randomUUID()
    const before = await db.boardTile.count({ where: { board_id } })
    const upload = vi.spyOn(getStorageAdapter(), 'upload')
    const id = await savedId(file, key)
    const used = await quota()
    upload.mockClear()
    const retry = await save(file, key)
    expect(retry.status).toBe(201)
    expect((await retry.json()).data[0].id).toBe(id)
    expect(await quota()).toBe(used)
    expect(upload).not.toHaveBeenCalled()
    expect(await db.boardTile.count({ where: { board_id } })).toBe(before + 1)
  })

  async function savedId(file: File, key?: string) {
    const response = await save(file, key)
    expect(response.status).toBe(201)
    return (await response.json()).data[0].id as string
  }

  it('commits one placement per photo even when retries overlap', async () => {
    const files = await Promise.all(['green', 'blue'].map(photo))
    const before = await db.boardTile.count({ where: { board_id } })
    const assets = await db.mediaAsset.count({ where: { owner_id } })
    const ids = await Promise.all(
      files.map(async (file) => {
        const key = randomUUID()
        const results = await Promise.all([savedId(file, key), savedId(file, key)])
        expect(results[0]).toBe(results[1])
        return results[0]
      })
    )
    expect(await db.mediaAsset.count({ where: { owner_id } })).toBe(assets + 2)
    expect(ids[0]).not.toBe(ids[1])
    expect(await db.boardTile.count({ where: { board_id } })).toBe(before + 2)
    expect(await db.tileMedia.count({ where: { tile_id: { in: ids } } })).toBe(2)
  })

  it('accepts a complete retry after a truncated multipart body', async () => {
    const file = await photo('orange')
    const key = randomUUID()
    const body = new FormData()
    body.append('file', file)
    body.append('board_id', board_id)
    const request = new Request('http://127.0.0.1/api/tiles', { method: 'POST', body })
    request.headers.set('Idempotency-Key', key)
    const bytes = await request.arrayBuffer()
    const before = await db.tile.count({ where: { owner_id } })
    const interrupted = await POST(
      new NextRequest(request.url, {
        method: 'POST',
        headers: request.headers,
        body: bytes.slice(0, bytes.byteLength / 2),
      })
    )
    expect(interrupted.status).toBe(400)
    await savedId(file, key)
    expect(await db.tile.count({ where: { owner_id } })).toBe(before + 1)
  })

  it('keeps intentional repeats, different photos and unkeyed requests independent', async () => {
    const file = await photo('pink')
    const key = randomUUID()
    const ids = [
      await savedId(file, key),
      await savedId(file, randomUUID()),
      await savedId(file),
      await savedId(file),
      await savedId(await photo('yellow'), key),
    ]
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('still requires write scope and board ownership and never revives deleted tiles', async () => {
    const file = await photo('purple')
    const key = randomUUID()
    const id = await savedId(file, key)
    const reader = await createApiKey(owner_id, 'Read only', ['tiles:read'])
    expect((await save(file, key, board_id, reader.key)).status).toBe(403)
    expect((await save(file, key, foreign)).status).toBe(400)
    const writer = await createApiKey(other, 'Other owner', ['tiles:write'])
    expect((await save(file, key, board_id, writer.key)).status).toBe(400)
    expect((await save(file, 'x'.repeat(65))).status).toBe(400)
    await db.tile.update({ where: { id }, data: { deleted_at: new Date() } })
    expect((await save(file, key)).status).toBe(409)
  })
})
