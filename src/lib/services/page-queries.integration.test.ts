import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { db } from '@/lib/db/client'
import { getBoardDetail, listUserBoards } from './board-service'
import { listDashboardBoards, dashboardCounts } from './dashboard-boards'
import { searchBoards, searchBoardTiles, searchTiles } from './search-service'

const host = new URL(process.env.DATABASE_URL || 'postgres://unset').hostname

describe.skipIf(!['localhost', '127.0.0.1'].includes(host))(
  'page queries',
  () => {
    const owner_id = randomUUID()
    const viewerId = randomUUID()
    const board_id = randomUUID()
    const query = 'fixture' + owner_id.replaceAll('-', '')

    beforeAll(async () => {
      await db.user.createMany({
        data: [owner_id, viewerId].map((id) => ({ id, email: id + '@example.test' })),
      })
      await db.board.createMany({
        data: [
          { id: board_id, owner_id, name: 'Board' },
          { owner_id, name: 'Empty' },
          { owner_id, name: 'Deleted', deleted_at: new Date() },
        ],
      })
    })

    afterAll(async () => {
      await db.tile.deleteMany({ where: { owner_id } })
      await db.user.deleteMany({ where: { id: { in: [owner_id, viewerId] } } })
    })

    async function placeTile(position: number, is_cover: boolean) {
      const created_at = new Date(2025, 0, position)
      const tile = await db.tile.create({
        data: { owner_id, title: query, created_at },
      })
      const asset = await db.mediaAsset.create({
        data: {
          owner_id,
          width: 20,
          height: 30,
          bytes_original: 100,
          bytes_thumbnail: 50,
          image_sizes: {},
          signed_urls: { thumbnail: 'thumb' + position, original: 'original' },
          signed_urls_expire_at: new Date(Date.now() + 3600000),
        },
      })
      const media = await db.tileMedia.create({
        data: { tile_id: tile.id, asset_id: asset.id, position: 0 },
      })
      await db.tile.update({
        where: { id: tile.id },
        data: { cover_media_id: media.id },
      })
      await db.boardTile.create({
        data: { board_id, tile_id: tile.id, is_cover, created_at },
      })
      return { tile, asset }
    }

    it('paginates tied keys across owned and invited boards beyond the old limits', async () => {
      const userId = randomUUID()
      const term = 'paging' + userId.replaceAll('-', '')
      const date = new Date('2025-02-01')
      await db.user.create({ data: { id: userId, email: userId + '@example.test' } })
      try {
        const data = Array.from({ length: 225 }, (_, index) => ({
          id: randomUUID(), owner_id: userId, created_at: date, updated_at: date,
          name: index === 224 ? term + ' %_' : term,
          visibility: index === 224 ? 'public' : 'private',
        }))
        await db.board.createMany({ data })
        await db.boardViewer.create({ data: { board_id, user_id: userId, invited_by: owner_id } })
        expect(await dashboardCounts(userId)).toMatchObject({ all: 226, private: 225, public: 1, invited: 1 })
        const shared = await listDashboardBoards(userId, 'name', 'invited')
        expect(shared.boards.map(b => b.id)).toEqual([board_id])
        const picker = await listUserBoards(userId, { query: '%_' })
        expect(picker.boards.map(b => b.id)).toEqual([data[224].id])

        for (const sort of ['updated', 'created', 'name', 'tiles'] as const) {
          const seen: string[] = []
          let cursor: string | undefined
          do {
            const result = await listDashboardBoards(userId, sort, 'all', cursor, 24)
            seen.push(...result.boards.map(b => b.id))
            cursor = result.next ?? undefined
          } while (cursor && seen.length <= 226)
          expect(seen).toHaveLength(226)
          expect(new Set(seen)).toEqual(new Set([board_id, ...data.map(b => b.id)]))
        }
        const found: string[] = []
        let cursor: string | undefined
        do {
          const result = await searchBoards({ userId, query: term, cursor })
          found.push(...result.boards.map(b => b.id))
          cursor = result.next_cursor ?? undefined
        } while (cursor && found.length <= 225)
        expect(found).toEqual(data.map(b => b.id).sort().reverse())
        expect((await searchBoards({ query: term })).boards.map(b => b.id)).toEqual([data[224].id])
      } finally {
        await db.user.delete({ where: { id: userId } })
      }
    })

    it('uses live covers, preserves empty boards and refreshes after deletion', async () => {
      const first = await placeTile(1, false)
      const cover = await placeTile(2, true)
      expect((await listDashboardBoards(viewerId)).boards).toEqual([])
      await db.boardViewer.create({
        data: { board_id, user_id: viewerId, invited_by: owner_id },
      })
      expect((await listDashboardBoards(viewerId)).boards).toMatchObject([
        { id: board_id, owner_id, tile_count: 2n, asset_id: cover.asset.id },
      ])
      expect((await searchTiles({ query, userId: viewerId })).tiles).toHaveLength(2)
      await db.board.update({ where: { id: board_id }, data: { visibility: 'link_shared' } })
      expect((await listDashboardBoards(viewerId)).boards).toEqual([])
      expect((await searchTiles({ query, userId: viewerId })).tiles).toEqual([])
      await db.board.update({ where: { id: board_id }, data: { visibility: 'private' } })
      await db.boardViewer.deleteMany({ where: { board_id, user_id: viewerId } })
      expect((await listDashboardBoards(viewerId)).boards).toEqual([])
      const boards = (await listDashboardBoards(owner_id)).boards
      expect(boards).toHaveLength(2)
      expect(boards.find((b) => b.name === 'Empty')).toMatchObject({
        tile_count: 0n,
        asset_id: null,
      })
      expect(boards.find((b) => b.id === board_id)).toMatchObject({
        tile_count: 2n,
        asset_id: cover.asset.id,
      })

      expect((await searchTiles({ query })).tiles).toEqual([])
      const page = await searchTiles({ query, userId: owner_id, pageSize: 1 })
      expect(page.next_offset).toBe(1)
      expect(page.tiles[0].image?.thumbnail_url).toBe('thumb2')
      const nextTile = await searchTiles({ query, userId: owner_id, pageSize: 1, cursor: page.next_cursor! })
      expect(nextTile.tiles.map(tile => tile.id)).toEqual([first.tile.id])
      expect(nextTile.next_cursor).toBeNull()
      await expect(searchTiles({ query, userId: viewerId, cursor: page.next_cursor! })).rejects.toThrow()
      const scoped = await searchBoardTiles({ query, boardId: board_id })
      expect(scoped.tiles.map((t) => t.id)).toEqual([
        cover.tile.id,
        first.tile.id,
      ])
      const detail = await getBoardDetail(board_id, { pageSize: 1 })
      expect(detail?.board_tiles[0].tile._count?.media).toBe(1)
      expect(detail?.nextCursor).toBeTruthy()
      const next = await getBoardDetail(board_id, {
        pageSize: 1,
        cursor: detail?.nextCursor ?? undefined,
      })
      expect(next?.board_tiles[0].tile.id).toBe(first.tile.id)
      expect(next?.nextCursor).toBeNull()

      await db.tile.update({
        where: { id: cover.tile.id },
        data: { deleted_at: new Date() },
      })
      expect(
        (await listDashboardBoards(owner_id)).boards.find((b) => b.id === board_id)
      ).toMatchObject({
        tile_count: 1n,
        asset_id: first.asset.id,
      })
      expect(
        (await searchTiles({ query, userId: owner_id })).tiles.map((t) => t.id)
      ).toEqual([first.tile.id])
    })
  }
)
