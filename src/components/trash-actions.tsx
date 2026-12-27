'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useToast } from './toast'

interface TrashItem {
  type: 'tile' | 'board'
  id: string
  key: string
  name: string
  date: string
}

export function TrashList({ items }: { items: TrashItem[] }) {
  const router = useRouter()
  const { toast } = useToast()
  // Include deletion time in the key so a later deletion of the same item is visible.
  const [removed, setRemoved] = useState<string[]>([])
  const visible = items.filter(item => !removed.includes(item.key))

  async function remove({ type, id, key }: TrashItem, action: 'restore' | 'delete') {
    setRemoved(previous => [...previous, key])
    const restore = action === 'restore'
    const url = restore ? `/api/${type}s/${id}/restore` : `/api/trash/${type}s/${id}`
    try {
      const response = await fetch(url, { method: restore ? 'POST' : 'DELETE' })
      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error?.message || `Failed to ${action}`)
      }
    } catch (error) {
      setRemoved(previous => previous.filter(value => value !== key))
      toast({ type: 'error', message: error instanceof Error ? error.message : `Failed to ${action}` })
      return
    }

    const label = type === 'tile' ? 'Tile' : 'Board'
    toast({ type: 'success', message: `${label} ${restore ? 'restored' : 'permanently deleted'}` })
    router.refresh()
  }

  if (!visible.length) {
    return (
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
    )
  }

  return (
    <div className="space-y-8">
      {(['tile', 'board'] as const).map(type => {
        const rows = visible.filter(item => item.type === type)
        if (!rows.length) return null
        return (
          <section key={type}>
            <h2 className="text-lg font-semibold text-gray-900 mb-4">
              Deleted {type === 'tile' ? 'Tiles' : 'Boards'} ({rows.length})
            </h2>
            <div className="rounded-2xl border border-gray-200 bg-white divide-y divide-gray-200">
              {rows.map(item => (
                <div key={item.key} className="flex flex-wrap items-center justify-between gap-3 p-4 [overflow-wrap:anywhere]">
                  <div>
                    <p className="font-medium text-gray-900">{item.name}</p>
                    <p className="text-sm text-gray-500">Deleted {item.date}</p>
                  </div>
                  <TrashActions onRestore={() => remove(item, 'restore')} onDelete={() => remove(item, 'delete')} />
                </div>
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}

function TrashActions({ onRestore, onDelete }: { onRestore: () => void; onDelete: () => void }) {
  const [showConfirm, setShowConfirm] = useState(false)

  if (showConfirm) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-red-600">Delete forever?</span>
        <button onClick={onDelete} className="action action-danger">Yes</button>
        <button onClick={() => setShowConfirm(false)} className="action action-secondary">No</button>
      </div>
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button onClick={onRestore} className="action action-secondary">Restore</button>
      <button onClick={() => setShowConfirm(true)} className="action action-danger">Delete Forever</button>
    </div>
  )
}
