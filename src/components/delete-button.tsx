'use client'

/**
 * Delete Button Component
 *
 * Soft-delete tile or board with confirmation.
 */

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useToast } from './toast'

interface DeleteButtonProps {
  type: 'tile' | 'board'
  id: string
  name: string
  redirectTo?: string
}

export function DeleteButton({ type, id, name, redirectTo = '/dashboard' }: DeleteButtonProps) {
  const router = useRouter()
  const { toast } = useToast()
  const [showConfirm, setShowConfirm] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)

  const handleDelete = async () => {
    setIsDeleting(true)
    try {
      const res = await fetch(`/api/${type}s/${id}`, {
        method: 'DELETE',
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error?.message || 'Failed to delete')
      }

      toast({ message: `${type === 'tile' ? 'Tile' : 'Board'} moved to trash`, type: 'success' })
      router.push(redirectTo)
      router.refresh()
    } catch (err) {
      toast({
        message: err instanceof Error ? err.message : 'Failed to delete',
        type: 'error',
      })
      setIsDeleting(false)
      setShowConfirm(false)
    }
  }

  if (showConfirm) {
    return (
      <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg">
        <span className="text-sm text-red-700">Delete &ldquo;{name}&rdquo;?</span>
        <button
          onClick={handleDelete}
          disabled={isDeleting}
          className="text-sm text-red-600 hover:text-red-800 font-medium"
        >
          {isDeleting ? 'Deleting...' : 'Yes, delete'}
        </button>
        <button
          onClick={() => setShowConfirm(false)}
          disabled={isDeleting}
          className="text-sm text-gray-600 hover:text-gray-800"
        >
          Cancel
        </button>
      </div>
    )
  }

  return (
    <button
      onClick={() => setShowConfirm(true)}
      className="text-sm text-red-600 hover:text-red-800"
    >
      Delete
    </button>
  )
}
