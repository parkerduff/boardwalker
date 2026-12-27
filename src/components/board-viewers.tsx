'use client'

import { useEffect, useState } from 'react'

interface Viewer {
  user_id: string
  username: string | null
  email: string
}

interface BoardViewersProps {
  boardId: string
  active: boolean
  disabled: boolean
  onSaving: (saving: boolean) => void
}

export function BoardViewers({ boardId, active, disabled, onSaving }: BoardViewersProps) {
  const endpoint = `/api/boards/${boardId}/viewers`
  const [viewers, setViewers] = useState<Viewer[]>([])
  const [identifier, setIdentifier] = useState('')
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch(endpoint, { signal: controller.signal })
        if (!response.ok) throw new Error()
        setViewers((await response.json()).data)
      } catch {
        if (!controller.signal.aborted) setError('Could not load viewers. Reopen Share to retry.')
      } finally {
        if (!controller.signal.aborted) setBusy(false)
      }
    }
    load()
    return () => controller.abort()
  }, [endpoint])

  async function update(removeId?: string) {
    onSaving(true)
    setBusy(true)
    setError('')
    try {
      const response = removeId
        ? await fetch(endpoint + '/' + removeId, { method: 'DELETE' })
        : await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ identifier: identifier.trim() }),
          })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error?.message || 'Could not update viewers')
      if (removeId) {
        setViewers(current => current.filter(viewer => viewer.user_id !== removeId))
      } else {
        setViewers(current => [result.data, ...current])
        setIdentifier('')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update viewers')
    } finally {
      onSaving(false)
      setBusy(false)
    }
  }

  if (!active && !viewers.length && !error) return null
  return (
    <section className="mt-4 space-y-3 text-sm">
      {active ? (
        <form onSubmit={event => { event.preventDefault(); update() }}>
          <label className="block mb-2" htmlFor="viewer">Invite an existing user to view this board</label>
          <div className="flex gap-2">
            <input id="viewer" value={identifier} onChange={event => setIdentifier(event.target.value)}
              placeholder="Email or username" disabled={disabled || busy} required
              className="min-w-0 flex-1 rounded-md border border-stone-300 px-3 py-2" />
            <button disabled={disabled || busy || !identifier.trim()} className="action action-primary">Invite</button>
          </div>
        </form>
      ) : (
        <p>These viewers regain access if you switch back to Private.</p>
      )}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <ul aria-label="Private board viewers" aria-live="polite">
        {viewers.map(viewer => (
          <li key={viewer.user_id} className="flex items-center justify-between gap-3 border-t py-3">
            <span className="truncate">{viewer.username && '@' + viewer.username + ' · '}{viewer.email}</span>
            <button disabled={disabled || busy} onClick={() => update(viewer.user_id)}
              className="text-red-700" aria-label={'Remove ' + viewer.email}>Remove</button>
          </li>
        ))}
      </ul>
    </section>
  )
}
