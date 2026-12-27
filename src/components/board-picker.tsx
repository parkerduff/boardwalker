'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { BoardListItemDto } from '@/lib/dto/types'
import { useToast } from './toast'

interface BoardPickerProps {
  tileId: string
  memberIds?: string[]
  loadingMemberships?: boolean
  copy?: boolean
  boardPath?: string
  close: (saved: boolean) => void
}

export function BoardPicker({ tileId, memberIds = [], loadingMemberships, copy, boardPath, close }: BoardPickerProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const router = useRouter()
  const { toast } = useToast()
  const [boards, setBoards] = useState<BoardListItemDto[]>([])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)
  const [saving, setSaving] = useState('')
  const [error, setError] = useState('')
  const title = copy ? 'Save a copy to your board' : 'Add to board'

  useEffect(() => {
    const modal = dialog.current!
    const overflow = document.body.style.overflow
    if (overflow !== 'hidden') document.body.style.overflow = 'hidden'
    modal.showModal()
    return () => {
      modal.close()
      if (overflow !== 'hidden') document.body.style.overflow = overflow
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      setFailed(false)
      setLoading(true)
      const params = new URLSearchParams({ filter: 'owned', pageSize: '100' })
      const items: BoardListItemDto[] = []
      try {
        while (!controller.signal.aborted) {
          const response = await fetch('/api/boards?' + params, { signal: controller.signal })
          if (response.status === 401) {
            router.push('/login?redirect=' + encodeURIComponent(location.pathname + location.search))
            return
          }
          if (!response.ok) throw new Error()
          const page = await response.json()
          items.push(...page.data)
          if (!page.next_cursor) break
          params.set('cursor', page.next_cursor)
        }
        if (!controller.signal.aborted) setBoards(items)
      } catch {
        if (!controller.signal.aborted) setFailed(true)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    load()
    return () => controller.abort()
  }, [attempt, router])

  async function save(board: BoardListItemDto) {
    setSaving(board.id)
    setError('')
    try {
      const shareToken = boardPath?.startsWith('/b/') ? boardPath.slice(3) : undefined
      const response = await fetch(copy ? '/api/tiles/copy' : `/api/boards/${board.id}/tiles`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(copy
          ? { tile_id: tileId, board_id: board.id, share_token: shareToken }
          : { tile_id: tileId }),
      })
      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error?.message || 'Could not save to board')
      }
      toast({ message: `${copy ? 'Saved a copy to' : 'Added to'} ${board.name}`, type: 'success' })
      close(true)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save to board')
    } finally {
      setSaving('')
    }
  }

  const members = new Set(memberIds)
  const matches = boards.filter(board => board.name.toLowerCase().includes(query.trim().toLowerCase()))
  const available = matches.filter(board => !members.has(board.id))
  const added = matches.filter(board => members.has(board.id))

  return (
    <dialog ref={dialog} aria-label={title} className="board-picker"
      onKeyDown={event => event.stopPropagation()}
      onCancel={event => {
        event.preventDefault()
        event.stopPropagation()
        if (!saving) close(false)
      }}
      onClick={event => {
        event.stopPropagation()
        if (!saving && event.target === event.currentTarget) close(false)
      }}>
      <div className="flex flex-col min-h-0">
        <header className="flex items-center justify-between pl-5 pr-2 py-2">
          <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
          <button type="button" aria-label="Close board picker" className="size-11 text-2xl" disabled={!!saving} onClick={() => close(false)}>×</button>
        </header>
        <input type="search" aria-label="Search boards" placeholder="Search boards"
          className="mx-4 h-11 shrink-0 rounded-xl px-4 text-base bg-current/10"
          value={query} onChange={event => setQuery(event.target.value)} />
        {error && <p role="alert" className="px-5 pt-3 text-sm">{error}</p>}
        <div className="overflow-y-auto overscroll-contain px-3 py-3">
          {failed ? (
            <button className="min-h-11 px-2" onClick={() => setAttempt(attempt + 1)}>Couldn’t load boards. Retry</button>
          ) : loading || loadingMemberships ? (
            <p role="status" className="p-3">Loading boards…</p>
          ) : matches.length === 0 ? (
            <p role="status" className="p-3">{boards.length ? 'No matching boards' : 'Create a board first to save here.'}</p>
          ) : (
            <>
              {available.map(board => (
                <button type="button" key={board.id} disabled={!!saving} onClick={() => save(board)}
                  className="flex w-full items-center justify-between gap-3 text-left min-h-14 rounded-xl p-2 hover:bg-current/10">
                  <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{board.name}
                    <span className="block text-xs font-normal opacity-70">{board.tile_count} {board.tile_count === 1 ? 'tile' : 'tiles'}</span>
                  </span>
                  <span aria-hidden="true" className="text-xl px-2">{saving === board.id ? '…' : '+'}</span>
                </button>
              ))}
              {added.length > 0 && <h3 className="px-2 pt-4 text-sm font-medium opacity-70">Already on</h3>}
              {added.map(board => (
                <div key={board.id} className="flex items-center justify-between min-h-12 gap-2 px-2 opacity-75">
                  <span className="[overflow-wrap:anywhere]">{board.name}</span>
                  <span aria-hidden="true" className="px-2">✓</span>
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </dialog>
  )
}
