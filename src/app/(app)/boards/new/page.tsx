import { BoardFields } from '@/components/board-fields'
/**
 * Create Board Page
 *
 * Form to create a new board.
 */

import { requireSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createBoard } from '@/lib/services/board-service'

export const dynamic = 'force-dynamic'

export default async function CreateBoardPage() {
  try {
    await requireSessionUser()
  } catch {
    redirect('/login')
  }

  async function handleCreateBoard(formData: FormData): Promise<void> {
    'use server'
    const name = formData.get('name') as string
    const description = formData.get('description') as string
    const visibility = formData.get('visibility') as 'private' | 'public' | 'link_shared'

    if (!name?.trim()) return

    const sessionUser = await requireSessionUser()
    const board = await createBoard({
      userId: sessionUser.id,
      name: name.trim(),
      description: description?.trim() || undefined,
      visibility: visibility || 'private',
    })

    redirect(`/boards/${board.id}`)
  }

  return (
    <div className="max-w-xl">
      <h1 className="mb-4 text-lg font-semibold">New board</h1>
      <form action={handleCreateBoard}>
        <BoardFields />
        <div className="mt-4 flex justify-end gap-3">
          <Link href="/dashboard" className="action action-secondary">Cancel</Link>
          <button type="submit" className="action action-primary">Create board</button>
        </div>
      </form>
    </div>
  )
}
