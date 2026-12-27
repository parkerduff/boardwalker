import { isPersonal } from '@/lib/personal'
/**
 * Trash View Page
 *
 * Shows soft-deleted tiles and boards.
 * Allows restore or permanent delete.
 */

import { requireSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { db } from '@/lib/db/client'
import { TrashList } from '@/components/trash-actions'

export const dynamic = 'force-dynamic'

function trashItem(type: 'tile' | 'board', id: string, name: string, deletedAt: Date) {
  return {
    type,
    id,
    name,
    key: `${type}:${id}:${deletedAt.getTime()}`,
    date: deletedAt.toLocaleDateString(),
  }
}

export default async function TrashPage() {
  let user
  try {
    user = await requireSessionUser()
  } catch {
    redirect('/login')
  }

  // Fetch deleted tiles and boards in parallel
  const [deletedTiles, deletedBoards] = await Promise.all([
    db.tile.findMany({
      select: { id: true, title: true, deleted_at: true },
      where: {
        owner_id: user.id,
        deleted_at: { not: null },
      },
      orderBy: { deleted_at: 'desc' },
      take: 50,
    }),
    db.board.findMany({
      select: { id: true, name: true, deleted_at: true },
      where: {
        owner_id: user.id,
        deleted_at: { not: null },
      },
      orderBy: { deleted_at: 'desc' },
      take: 50,
    }),
  ])

  const items = [
    ...deletedTiles.map(tile => trashItem('tile', tile.id, tile.title || 'Untitled tile', tile.deleted_at!)),
    ...deletedBoards.map(board => trashItem('board', board.id, board.name, board.deleted_at!)),
  ]

  return (
    <>
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-lg font-semibold text-gray-900">Recently Deleted</h1>
        <p className="mt-1 text-sm text-gray-500">
          {isPersonal ? 'Items stay here until you restore or permanently delete them' : 'Items are permanently deleted after 30 days'}
        </p>
      </div>
      <TrashList items={items} />
    </>
  )
}
