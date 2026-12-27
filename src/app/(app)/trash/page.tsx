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
import { TrashActions } from '@/components/trash-actions'

export const dynamic = 'force-dynamic'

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

  const hasItems = deletedTiles.length > 0 || deletedBoards.length > 0

  return (
    <>
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-lg font-semibold text-gray-900">Recently Deleted</h1>
        <p className="mt-1 text-sm text-gray-500">
          {isPersonal ? 'Items stay here until you restore or permanently delete them' : 'Items are permanently deleted after 30 days'}
        </p>
      </div>
        {!hasItems ? (
          <div className="text-center py-12">
            <svg
              className="mx-auto h-12 w-12 text-gray-400"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
              />
            </svg>
            <p className="mt-4 text-gray-500">Trash is empty</p>
          </div>
        ) : (
          <div className="space-y-8">
            {/* Deleted Tiles */}
            {deletedTiles.length > 0 && (
              <section>
                <h2 className="text-lg font-semibold text-gray-900 mb-4">
                  Deleted Tiles ({deletedTiles.length})
                </h2>
                <div className="rounded-2xl border border-gray-200 bg-white divide-y divide-gray-200">
                  {deletedTiles.map((tile) => (
                    <div
                      key={tile.id}
                      className="flex flex-wrap items-center justify-between gap-3 p-4 [overflow-wrap:anywhere]"
                    >
                      <div>
                        <p className="font-medium text-gray-900">
                          {tile.title || 'Untitled tile'}
                        </p>
                        <p className="text-sm text-gray-500">
                          Deleted {tile.deleted_at?.toLocaleDateString()}
                        </p>
                      </div>
                      <TrashActions type="tile" id={tile.id} name={tile.title || 'this tile'} />
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Deleted Boards */}
            {deletedBoards.length > 0 && (
              <section>
                <h2 className="text-lg font-semibold text-gray-900 mb-4">
                  Deleted Boards ({deletedBoards.length})
                </h2>
                <div className="rounded-2xl border border-gray-200 bg-white divide-y divide-gray-200">
                  {deletedBoards.map((board) => (
                    <div
                      key={board.id}
                      className="flex flex-wrap items-center justify-between gap-3 p-4 [overflow-wrap:anywhere]"
                    >
                      <div>
                        <p className="font-medium text-gray-900">{board.name}</p>
                        <p className="text-sm text-gray-500">
                          Deleted {board.deleted_at?.toLocaleDateString()}
                        </p>
                      </div>
                      <TrashActions type="board" id={board.id} name={board.name} />
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
    </>
  )
}
