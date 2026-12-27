import { isPersonal } from '@/lib/personal'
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
        <div className="mb-6">
          <Link href="/dashboard" className="text-sm text-gray-500 hover:text-gray-900">
            ← Dashboard
          </Link>
          <h1 className="mt-2 text-2xl font-semibold text-gray-900">
            Create New Board
          </h1>
        </div>
        <form action={handleCreateBoard} className="bg-white rounded-lg shadow p-6 space-y-6">
          {/* Name */}
          <div>
            <label htmlFor="name" className="block text-sm font-medium text-gray-700">
              Board Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              id="name"
              name="name"
              required
              maxLength={100}
              placeholder="My Inspiration Board"
              className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
            />
            <p className="mt-1 text-xs text-gray-500">Max 100 characters</p>
          </div>

          {/* Description */}
          <div>
            <label htmlFor="description" className="block text-sm font-medium text-gray-700">
              Description
            </label>
            <textarea
              id="description"
              name="description"
              rows={3}
              maxLength={2000}
              placeholder="A collection of inspiring images..."
              className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
            />
            <p className="mt-1 text-xs text-gray-500">Optional, max 2000 characters</p>
          </div>

          {!isPersonal && <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Visibility
            </label>
            <div className="space-y-2">
              <label className="flex items-start gap-3 p-3 rounded-lg border border-gray-200 cursor-pointer hover:bg-gray-50">
                <input
                  type="radio"
                  name="visibility"
                  value="private"
                  defaultChecked
                  className="mt-0.5"
                />
                <div>
                  <span className="font-medium text-gray-900">Private</span>
                  <p className="text-sm text-gray-500">You and invited viewers</p>
                </div>
              </label>
              <label className="flex items-start gap-3 p-3 rounded-lg border border-gray-200 cursor-pointer hover:bg-gray-50">
                <input
                  type="radio"
                  name="visibility"
                  value="public"
                  className="mt-0.5"
                />
                <div>
                  <span className="font-medium text-gray-900">Public</span>
                  <p className="text-sm text-gray-500">Anyone can view this board</p>
                </div>
              </label>
              <label className="flex items-start gap-3 p-3 rounded-lg border border-gray-200 cursor-pointer hover:bg-gray-50">
                <input
                  type="radio"
                  name="visibility"
                  value="link_shared"
                  className="mt-0.5"
                />
                <div>
                  <span className="font-medium text-gray-900">Link only</span>
                  <p className="text-sm text-gray-500">Only people with the link can view</p>
                </div>
              </label>
            </div>
          </div>}

          {/* Submit */}
          <div className="flex gap-3">
            <button
              type="submit"
              className="flex-1 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
            >
              Create Board
            </button>
            <Link
              href="/dashboard"
              className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Cancel
            </Link>
          </div>
        </form>
    </div>
  )
}
