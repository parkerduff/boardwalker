'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireSessionUser } from '@/lib/auth'
import { db } from '@/lib/db/client'

export async function setBoardCover(boardId: string, tileId: string) {
  const user = await requireSessionUser()
  z.string().uuid().parse(boardId)
  z.string().uuid().parse(tileId)

  await db.$transaction(async (tx) => {
    // Serialize competing selections on this board before clearing the old cover.
    await tx.board.update({
      where: { id: boardId, owner_id: user.id, deleted_at: null },
      data: { updated_at: new Date() },
    })
    await tx.boardTile.updateMany({
      where: { board_id: boardId, is_cover: true },
      data: { is_cover: false },
    })
    await tx.boardTile.update({
      where: {
        board_id_tile_id: { board_id: boardId, tile_id: tileId },
        tile: { deleted_at: null },
      },
      data: { is_cover: true },
    })
  })
  revalidatePath('/dashboard')
}
