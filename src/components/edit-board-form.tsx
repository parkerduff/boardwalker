'use client'

/**
 * Edit Board Form Component
 *
 * Inline edit form for board metadata (name, description, visibility).
 */

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useToast } from './toast'
import { Spinner } from './ui/spinner'

type Visibility = 'private' | 'public' | 'link_shared'

interface EditBoardFormProps {
  boardId: string
  initialName: string
  initialDescription: string | null
  initialVisibility: Visibility
}

export function EditBoardForm({
  boardId,
  initialName,
  initialDescription,
  initialVisibility,
}: EditBoardFormProps) {
  const router = useRouter()
  const { toast } = useToast()
  const [isEditing, setIsEditing] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [name, setName] = useState(initialName)
  const [description, setDescription] = useState(initialDescription ?? '')
  const [visibility, setVisibility] = useState<Visibility>(initialVisibility)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    if (!name.trim()) {
      toast({ message: 'Board name is required', type: 'error' })
      return
    }

    setIsSubmitting(true)

    try {
      const res = await fetch(`/api/boards/${boardId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || null,
          visibility,
        }),
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error?.message || 'Failed to update board')
      }

      toast({ message: 'Board updated successfully', type: 'success' })
      setIsEditing(false)
      router.refresh()
    } catch (err) {
      toast({
        message: err instanceof Error ? err.message : 'Failed to update',
        type: 'error',
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleCancel = () => {
    setName(initialName)
    setDescription(initialDescription ?? '')
    setVisibility(initialVisibility)
    setIsEditing(false)
  }

  return (
    <>
      <button
        onClick={() => setIsEditing(true)}
        className="text-sm text-[--color-text-secondary] hover:text-[--color-text-primary] transition-colors"
      >
        Edit
      </button>

      {isEditing && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={(e) => e.target === e.currentTarget && handleCancel()}
        >
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-lg shadow-xl p-6 w-full max-w-md"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-medium text-[--color-text-primary] mb-4">Edit Board</h3>

            <div className="space-y-4">
              <div>
                <label htmlFor="name" className="block text-sm font-medium text-[--color-text-secondary]">
                  Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  id="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={100}
                  required
                  className="mt-1 block w-full rounded-md border border-[--color-border] px-3 py-2 text-sm focus:border-[--color-accent] focus:ring-1 focus:ring-[--color-accent]"
                />
              </div>

              <div>
                <label htmlFor="description" className="block text-sm font-medium text-[--color-text-secondary]">
                  Description
                </label>
                <textarea
                  id="description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={2000}
                  rows={3}
                  className="mt-1 block w-full rounded-md border border-[--color-border] px-3 py-2 text-sm focus:border-[--color-accent] focus:ring-1 focus:ring-[--color-accent]"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-[--color-text-secondary] mb-2">Visibility</label>
                <div className="space-y-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="visibility"
                      value="private"
                      checked={visibility === 'private'}
                      onChange={() => setVisibility('private')}
                      className="accent-[--color-accent]"
                    />
                    <span className="text-sm text-[--color-text-primary]">Private — You and invited viewers</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="visibility"
                      value="public"
                      checked={visibility === 'public'}
                      onChange={() => setVisibility('public')}
                      className="accent-[--color-accent]"
                    />
                    <span className="text-sm text-[--color-text-primary]">Public — Anyone can view</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="visibility"
                      value="link_shared"
                      checked={visibility === 'link_shared'}
                      onChange={() => setVisibility('link_shared')}
                      className="accent-[--color-accent]"
                    />
                    <span className="text-sm text-[--color-text-primary]">Link only — Anyone with a share link</span>
                  </label>
                </div>
              </div>
            </div>

            <div className="flex gap-2 mt-6">
              <button
                type="submit"
                disabled={isSubmitting}
                className="rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50 transition-colors flex items-center gap-2"
              >
                {isSubmitting && <Spinner className="w-4 h-4" />}
                {isSubmitting ? 'Saving...' : 'Save'}
              </button>
              <button
                type="button"
                onClick={handleCancel}
                disabled={isSubmitting}
                className="rounded-md border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  )
}
