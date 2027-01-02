import type { Prisma } from '@prisma/client'
import { db } from '@/lib/db/client'

/**
 * Who may use a board. The owner can do everything. People the owner lets add
 * tiles can always open it. Other invited people can open it while it is private.
 * Link-only access is checked separately, because it depends on the link.
 */
const invited = (userId: string): Prisma.BoardWhereInput => ({
  OR: [
    { board_viewers: { some: { user_id: userId, can_add: true } } },
    { visibility: 'private', board_viewers: { some: { user_id: userId } } },
  ],
})

export const boardsInvitedTo = (userId: string): Prisma.BoardWhereInput => ({
  deleted_at: null,
  ...invited(userId),
})

export const boardsOpenTo = (userId: string): Prisma.BoardWhereInput => ({
  deleted_at: null,
  OR: [{ owner_id: userId }, { visibility: 'public' }, invited(userId)],
})

export const boardsWritableBy = (userId: string): Prisma.BoardWhereInput => ({
  deleted_at: null,
  OR: [{ owner_id: userId }, { board_viewers: { some: { user_id: userId, can_add: true } } }],
})

export async function canAddToBoard(boardId: string, userId: string) {
  return !!await db.board.count({ where: { id: boardId, ...boardsWritableBy(userId) } })
}
