'use client'

import { BoardFields } from './board-fields'
import { usePersonalLibrary } from './library-mode'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useToast } from './toast'

interface CreateBoardModalProps {
  onClose: () => void
}

export function CreateBoardModal({ onClose }: CreateBoardModalProps) {
  const personal = usePersonalLibrary()
  const router = useRouter()
  const { toast } = useToast()

  // Escape to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [visibility, setVisibility] = useState<'private' | 'public' | 'link_shared'>('private')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim() || isSubmitting) return

    setIsSubmitting(true)
    try {
      const res = await fetch('/api/boards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || undefined,
          visibility,
        }),
      })

      if (!res.ok) {
        // Best-effort: parse server error envelope to surface the cause.
        const body = await res.json().catch(() => null) as
          | { error?: { message?: string } }
          | null
        throw new Error(body?.error?.message || 'Failed to create board')
      }

      const { data: board } = await res.json()
      router.push(`/boards/${board.id}`)
      router.refresh()
    } catch (err) {
      toast({
        message: err instanceof Error ? err.message : 'Failed to create board',
        type: 'error',
      })
      setIsSubmitting(false)
    }
  }

  return (
    <div className="sheet-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={event => { if (event.target === event.currentTarget) onClose() }}>
      <form role="dialog" aria-label="Create board" onSubmit={handleSubmit}
        className="mobile-sheet rounded-2xl bg-white shadow-xl px-4 pb-4 w-full max-w-md max-h-[92dvh] overflow-y-auto">
        <div className="sticky top-0 bg-white grid grid-cols-[1fr_auto_1fr] items-center py-2">
          <button type="button" onClick={onClose} disabled={isSubmitting}
            className="justify-self-start h-11 pr-2 text-sm text-stone-600">
            Cancel
          </button>
          <h2 className="font-semibold text-stone-900">New board</h2>
          <button type="submit" disabled={!name.trim() || isSubmitting}
            className="justify-self-end h-11 pl-2 text-sm font-semibold disabled:opacity-40">
            {isSubmitting ? 'Creating…' : 'Create'}
          </button>
        </div>
        <BoardFields
          name={name}
          setName={setName}
          description={description}
          setDescription={setDescription}
          visibility={visibility}
          setVisibility={setVisibility}
        />
      </form>
    </div>
  )
}
