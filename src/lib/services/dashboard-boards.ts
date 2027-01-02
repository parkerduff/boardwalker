import { Prisma } from '@prisma/client'
import { db } from '@/lib/db/client'
import { isPersonal } from '@/lib/personal'
import { personName } from '@/lib/person-name'
import { createNextCursor, validateCursor } from '@/lib/pagination'
import { signAssets } from './signed-urls'
import type { BoardModel } from './board-service'

export type DashboardFilter =
  | 'all'
  | 'private'
  | 'public'
  | 'link_shared'
  | 'invited'
export type DashboardSort = 'updated' | 'created' | 'name' | 'tiles'

type DashboardBoard = Omit<BoardModel, 'deleted_at'> & {
  tile_count: bigint
  can_add: boolean | null
  username: string | null
  email: string
  asset_id: string | null
  signed_urls: unknown
  signed_urls_expire_at: Date | null
  image_sizes: unknown
}

// Separate indexed membership lookups avoid scanning every board for an OR EXISTS.
function memberships(userId: string, key = Prisma.sql`NULL`) {
  const owned = Prisma.sql`
    SELECT b.id, b.visibility, false AS invited, ${key} AS sort_key FROM "Board" b
    WHERE owner_id = ${userId}::uuid AND deleted_at IS NULL`
  // Everyone on a private list knows each other, so their public boards belong here.
  // A hosted account would list every stranger's.
  const listed = isPersonal ? Prisma.sql`
    UNION ALL
    SELECT b.id, b.visibility, true AS invited, ${key} AS sort_key FROM "Board" b
    WHERE b.visibility = 'public' AND b.owner_id <> ${userId}::uuid AND b.deleted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM "BoardViewer" v
        WHERE v.board_id = b.id AND v.user_id = ${userId}::uuid AND v.can_add)` : Prisma.empty
  return Prisma.sql`
    ${owned}
    UNION ALL
    SELECT b.id, b.visibility, true AS invited, ${key} AS sort_key
    FROM "BoardViewer" v JOIN "Board" b ON b.id = v.board_id
    WHERE v.user_id = ${userId}::uuid AND b.owner_id <> ${userId}::uuid
      AND b.deleted_at IS NULL AND (v.can_add OR b.visibility = 'private')
    ${listed}`
}

export async function dashboardCounts(userId: string) {
  const rows = await db.$queryRaw<
    {
      visibility: 'private' | 'public' | 'link_shared'
      invited: boolean
      total: number
    }[]
  >`
    SELECT visibility, invited, count(*)::int AS total
    FROM (${memberships(userId)}) access GROUP BY visibility, invited`
  const counts = { all: 0, invited: 0, private: 0, public: 0, link_shared: 0 }
  for (const row of rows) {
    counts.all += row.total
    counts[row.visibility] += row.total
    if (row.invited) counts.invited += row.total
  }
  return counts
}

const liveTiles = Prisma.sql`
  FROM "BoardTile" bt JOIN "Tile" t ON t.id = bt.tile_id
  WHERE bt.board_id = b.id AND t.deleted_at IS NULL`

const sorts = {
  updated: Prisma.sql`b.updated_at`,
  created: Prisma.sql`b.created_at`,
  name: Prisma.sql`lower(b.name)`,
  tiles: Prisma.sql`NULL`,
}

export async function listDashboardBoards(
  userId: string,
  sort: DashboardSort = 'updated',
  filter: DashboardFilter = 'all',
  cursor?: string,
  pageSize = 9
) {
  if (!Object.hasOwn(sorts, sort)) throw new Error('Unknown sort')
  const resourceId = JSON.stringify(['dashboard', userId, sort, filter])
  const after = validateCursor(cursor, 'boards', resourceId)
  const visibility =
    filter === 'all'
      ? Prisma.empty
      : filter === 'invited'
        ? Prisma.sql`WHERE access.invited`
        : Prisma.sql`WHERE access.visibility = ${filter}`
  const direction = sort === 'name' ? Prisma.sql`ASC` : Prisma.sql`DESC`
  let boundary = Prisma.empty
  if (after) {
    const key =
      sort === 'tiles'
        ? Prisma.sql`${after.sortKey}::bigint`
        : sort === 'name'
          ? Prisma.sql`${after.sortKey}`
          : Prisma.sql`${after.sortKey}::timestamp`
    const operator = sort === 'name' ? Prisma.sql`>` : Prisma.sql`<`
    boundary = Prisma.sql`WHERE (sort_key, id) ${operator} (${key}, ${after.itemId}::uuid)`
  }

  // Only Most tiles needs counts before pagination. For other sorts, count and
  // select covers in a single lateral lookup per board on the requested page.
  // The placement foreign key guarantees the tile exists. Join only deleted
  // tiles to exclude them without fetching every live tile in the library.
  const candidates =
    sort === 'tiles'
      ? Prisma.sql`
    SELECT access.id, count(bt.tile_id) FILTER (WHERE deleted.id IS NULL) AS sort_key
    FROM (${memberships(userId)}) access
    LEFT JOIN "BoardTile" bt ON bt.board_id = access.id
    LEFT JOIN "Tile" deleted ON deleted.id = bt.tile_id AND deleted.deleted_at IS NOT NULL
    ${visibility}
    GROUP BY access.id`
      : Prisma.sql`SELECT id, sort_key FROM (${memberships(userId, sorts[sort])}) access ${visibility}`
  const count =
    sort === 'tiles' ? Prisma.sql`page.sort_key` : Prisma.sql`cover.total`
  const rows = await db.$queryRaw<
    (DashboardBoard & { sort_key: Date | string | bigint })[]
  >`
    WITH candidates AS (${candidates}), page AS MATERIALIZED (
      SELECT * FROM candidates ${boundary}
      ORDER BY sort_key ${direction}, id ${direction}
      LIMIT ${pageSize + 1}
    )
    SELECT b.id, b.owner_id, b.name, b.description, b.visibility, b.created_at, b.updated_at,
           page.sort_key, coalesce(${count}, 0) AS tile_count,
           a.id AS asset_id, a.signed_urls, a.signed_urls_expire_at, a.image_sizes,
           v.can_add, u.username, u.email
    FROM page JOIN "Board" b ON b.id = page.id
    JOIN "User" u ON u.id = b.owner_id
    LEFT JOIN "BoardViewer" v ON v.board_id = b.id AND v.user_id = ${userId}::uuid
    LEFT JOIN LATERAL (
      SELECT t.cover_media_id, count(*) OVER () AS total
      ${liveTiles}
      ORDER BY bt.is_cover DESC, bt.created_at, bt.tile_id LIMIT 1
    ) cover ON true
    LEFT JOIN "TileMedia" m ON m.id = cover.cover_media_id
    LEFT JOIN "MediaAsset" a ON a.id = m.asset_id
    ORDER BY page.sort_key ${direction}, page.id ${direction}
  `
  const boards = rows.slice(0, pageSize)
  const next = createNextCursor(boards, {
    resourceType: 'boards',
    resourceId,
    sortKeyName: sort,
    pageSize,
    hasMore: rows.length > pageSize,
    itemIdExtractor: (board) => board.id,
    sortKeyExtractor: ({ sort_key }) =>
      sort_key instanceof Date ? sort_key.toISOString() : String(sort_key),
  })
  return { boards, next }
}

export async function dashboardPage(
  userId: string,
  sort: DashboardSort = 'updated',
  filter: DashboardFilter = 'all',
  cursor?: string,
  pageSize = 9
) {
  const { boards, next } = await listDashboardBoards(
    userId,
    sort,
    filter,
    cursor,
    pageSize
  )
  const urls = await signAssets(
    boards.flatMap((board) =>
      board.asset_id ? [{ ...board, id: board.asset_id }] : []
    )
  )
  return {
    next,
    boards: boards.map((board) => ({
      id: board.id,
      name: board.name,
      description: board.description,
      visibility: board.visibility,
      invited: board.owner_id !== userId,
      canAdd: board.owner_id === userId || !!board.can_add,
      sharedBy: board.owner_id === userId ? null : personName(board),
      _count: { board_tiles: Number(board.tile_count) },
      coverUrl: board.asset_id
        ? urls.get(board.asset_id)?.thumbnail
        : undefined,
    })),
  }
}
