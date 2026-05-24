'use client'

/**
 * Trash Actions Component
 *
 * Restore or permanently delete items from trash.
 */

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useToast } from './toast'

interface TrashActionsProps {
  type: 'tile' | 'board'
  id: string
  name: string
}

export function TrashActions({ type, id }: TrashActionsProps) {
  const router = useRouter()
  const { toast } = useToast()
  const [isRestoring, setIsRestoring] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)

  const handleRestore = async () => {
    setIsRestoring(true)
    try {
      // Restore routes are at /api/tiles/:id/restore and /api/boards/:id/restore
      const res = await fetch(`/api/${type}s/${id}/restore`, {
        method: 'POST',
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error?.message || 'Failed to restore')
      }

      toast({ message: `${type === 'tile' ? 'Tile' : 'Board'} restored`, type: 'success' })
      router.refresh()
    } catch (err) {
      toast({
        message: err instanceof Error ? err.message : 'Failed to restore',
        type: 'error',
      })
    } finally {
      setIsRestoring(false)
    }
  }

  const handleDelete = async () => {
    setIsDeleting(true)
    try {
      const res = await fetch(`/api/trash/${type}s/${id}`, {
        method: 'DELETE',
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error?.message || 'Failed to delete')
      }

      toast({ message: `${type === 'tile' ? 'Tile' : 'Board'} permanently deleted`, type: 'success' })
      router.refresh()
    } catch (err) {
      toast({
        message: err instanceof Error ? err.message : 'Failed to delete',
        type: 'error',
      })
    } finally {
      setIsDeleting(false)
      setShowConfirm(false)
    }
  }

  if (showConfirm) {
    return (
      <div className="flex items-center gap-2">
        <span className="text-sm text-red-600">Delete forever?</span>
        <button
          onClick={handleDelete}
          disabled={isDeleting}
          className="text-sm text-red-600 hover:text-red-800 font-medium"
        >
          {isDeleting ? 'Deleting...' : 'Yes'}
        </button>
        <button
          onClick={() => setShowConfirm(false)}
          disabled={isDeleting}
          className="text-sm text-gray-600 hover:text-gray-800"
        >
          No
        </button>
      </div>
    )
  }

  return (
    <div className="flex items-center gap-3">
      <button
        onClick={handleRestore}
        disabled={isRestoring}
        className="text-sm text-blue-600 hover:text-blue-800"
      >
        {isRestoring ? 'Restoring...' : 'Restore'}
      </button>
      <button
        onClick={() => setShowConfirm(true)}
        className="text-sm text-red-600 hover:text-red-800"
      >
        Delete Forever
      </button>
    </div>
  )
}
