import { NextRequest } from 'next/server'
import { expect, it, vi } from 'vitest'
import { GET } from './route'

vi.mock('@/lib/env', () => ({ env: { CRON_SECRET: 'test-only' } }))
vi.mock('@/lib/db/client', () => ({
  db: {
    tile: { findMany: async () => [] },
    board: { findMany: async () => [] },
    mediaAsset: {
      findMany: async () => [
        { id: 'abandoned', owner_id: 'owner', purge_pending: false },
        { id: 'retry', owner_id: 'owner', purge_pending: true },
      ],
    },
  },
}))
vi.mock('@/lib/services/tile-service', () => ({
  purgeOrphanAssets: async () => ({ purged: 1, skipped: 0, failed: 0 }),
}))

it('counts abandoned uploads once and includes successful retries in the total', async () => {
  const response = await GET(new NextRequest('https://example.com/api/cron/cleanup', {
    headers: { Authorization: 'Bearer test-only' },
  }))
  expect((await response.json()).data).toMatchObject({ purged_assets: 2, retried_assets: 1 })
})
