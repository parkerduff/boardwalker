'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useToast } from './toast'
import { groupTrashRows, mergeTrashRows, type RestoreStatus, type TrashItem, type TrashRow } from './trash-rows'

export function TrashList({ items }: { items: TrashItem[] }) {
  const router = useRouter()
  const { toast } = useToast()
  // Include deletion time in the key so a later deletion of the same item is visible.
  const [removed, setRemoved] = useState<string[]>([])
  const [initialKeys] = useState(() => new Set(items.map(item => item.key)))
  const [source, setSource] = useState(items)
  const [slots, setSlots] = useState<TrashRow[]>(items)
  if (source !== items) {
    setSource(items)
    setSlots(mergeTrashRows(slots, items))
  }

  const visible = slots.filter(item => !removed.includes(item.key))
  const groups = groupTrashRows(visible, initialKeys)

  function markRestore(key: string, status?: RestoreStatus) {
    setSlots(previous => previous.map(row => row.key === key ? { ...row, status } : row))
  }

  async function remove({ type, id, key }: TrashItem, action: 'restore' | 'delete') {
    const restore = action === 'restore'
    if (restore) markRestore(key, 'Restoring…')
    else setRemoved(previous => [...previous, key])
    const url = restore ? `/api/${type}s/${id}/restore` : `/api/trash/${type}s/${id}`
    try {
      const response = await fetch(url, { method: restore ? 'POST' : 'DELETE' })
      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error?.message || `Failed to ${action}`)
      }
    } catch (error) {
      if (restore) markRestore(key)
      else setRemoved(previous => previous.filter(value => value !== key))
      toast({ type: 'error', message: error instanceof Error ? error.message : `Failed to ${action}` })
      return
    }

    if (restore) markRestore(key, 'Restored')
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
      {groups.map(({ title, rows, mixed }) => {
        if (!rows.length) return null
        return (
          <section key={title}>
            <h2 className="text-lg font-semibold text-gray-900 mb-4">
              {title} ({rows.filter(row => row.status !== 'Restored').length})
            </h2>
            <div className="rounded-2xl border border-gray-200 bg-white divide-y divide-gray-200">
              {rows.map(item => (
                <div key={item.key} className="flex flex-wrap items-center justify-between gap-3 p-4 [overflow-wrap:anywhere]">
                  <div>
                    <p className="font-medium text-gray-900">{item.name}</p>
                    <p className="text-sm text-gray-500">
                      {mixed && (item.type === 'tile' ? 'Tile · ' : 'Board · ')}Deleted {item.date}
                    </p>
                  </div>
                  <TrashActions
                    status={item.status}
                    onRestore={() => remove(item, 'restore')}
                    onDelete={() => remove(item, 'delete')}
                  />
                </div>
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}

function TrashActions({ status, onRestore, onDelete }: {
  status?: RestoreStatus
  onRestore: () => void
  onDelete: () => void
}) {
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
      <button
        aria-disabled={!!status}
        tabIndex={status === 'Restored' ? -1 : 0}
        onClick={status ? undefined : onRestore}
        className="action action-secondary relative aria-disabled:cursor-default"
      >
        <span className={status ? 'invisible' : ''}>Restore</span>
        <span role="status" className="absolute inset-0 flex items-center justify-center text-teal-800">
          {status}
        </span>
      </button>
      <button
        disabled={!!status}
        onClick={() => setShowConfirm(true)}
        className={status === 'Restored' ? 'action action-danger invisible' : 'action action-danger'}
      >
        Delete Forever
      </button>
    </div>
  )
}
