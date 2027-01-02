'use client'

import { useEffect, useState } from 'react'

interface Viewer {
  user_id: string
  username: string | null
  email: string
  can_add: boolean
}

interface BoardViewersProps {
  boardId: string
  /** On other boards, people can already look, so inviting only lets them add. */
  isPrivate: boolean
  disabled: boolean
  onSaving: (saving: boolean) => void
}

export function BoardViewers({ boardId, isPrivate, disabled, onSaving }: BoardViewersProps) {
  const endpoint = `/api/boards/${boardId}/viewers`
  const [viewers, setViewers] = useState<Viewer[]>([])
  const [people, setPeople] = useState<string[]>()
  const [identifier, setIdentifier] = useState('')
  const [canAdd, setCanAdd] = useState(false)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch(endpoint, { signal: controller.signal })
        if (!response.ok) throw new Error()
        const result = await response.json()
        setViewers(result.data)
        setPeople(result.people)
      } catch {
        if (!controller.signal.aborted) setError('Could not load people. Reopen Share to retry.')
      } finally {
        if (!controller.signal.aborted) setBusy(false)
      }
    }
    load()
    return () => controller.abort()
  }, [endpoint])

  async function send(method: string, path: string, body: object | undefined, done: (data: Viewer) => void) {
    onSaving(true)
    setBusy(true)
    setError('')
    try {
      const response = await fetch(endpoint + path, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error?.message || 'Could not update people')
      done(result.data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update people')
    } finally {
      onSaving(false)
      setBusy(false)
    }
  }

  const invite = () => send('POST', '', { identifier: identifier.trim(), can_add: canAdd || !isPrivate }, viewer => {
    setViewers(current => [viewer, ...current])
    setIdentifier('')
  })
  const change = (id: string, can_add: boolean) => send('PATCH', '/' + id, { can_add }, () => {
    setViewers(current => current.map(viewer => viewer.user_id === id ? { ...viewer, can_add } : viewer))
  })
  const remove = (id: string) => send('DELETE', '/' + id, undefined, () => {
    setViewers(current => current.filter(viewer => viewer.user_id !== id))
  })

  const invited = new Set(viewers.map(viewer => viewer.email))
  const available = people?.filter(login => !invited.has(login))
  const field = 'min-w-0 min-h-11 flex-1 rounded-md border border-stone-300 bg-white px-3 py-2'
  return (
    <section className="mt-6 border-t pt-4 space-y-3 text-sm">
      <h4 className="font-medium">{isPrivate ? 'People' : 'People who can add tiles'}</h4>
      {available?.length === 0 ? (
        <p className="text-stone-600">{people?.length
          ? 'Everyone who can open this Boardwalker is already here.'
          : 'Nobody else can open this Boardwalker yet.'}</p>
      ) : (
        <form className="space-y-2" onSubmit={event => { event.preventDefault(); invite() }}>
          <div className="flex gap-2">
            {available ? (
              <select aria-label="Person" value={identifier} onChange={event => setIdentifier(event.target.value)}
                disabled={disabled || busy} required className={field}>
                <option value="">Choose a person</option>
                {available.map(login => <option key={login}>{login}</option>)}
              </select>
            ) : (
              <input aria-label="Email or username" value={identifier} onChange={event => setIdentifier(event.target.value)}
                placeholder="Email or username" disabled={disabled || busy} required className={field} />
            )}
            <button disabled={disabled || busy || !identifier.trim()} className="action action-primary">
              {isPrivate ? 'Invite' : 'Let them add'}
            </button>
          </div>
          {isPrivate && (
            <label className="flex min-h-11 items-center gap-2">
              <input type="checkbox" className="size-4" checked={canAdd} onChange={event => setCanAdd(event.target.checked)} />
              They can add tiles too
            </label>
          )}
        </form>
      )}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <ul aria-label="People invited to this board" aria-live="polite">
        {viewers.map(viewer => (
          <li key={viewer.user_id} className="flex items-center justify-between gap-2 border-t py-2">
            <span className="min-w-0 flex-1 truncate">{viewer.username && '@' + viewer.username + ' · '}{viewer.email}</span>
            <select aria-label={'Access for ' + viewer.email} value={viewer.can_add ? 'add' : 'look'}
              disabled={disabled || busy} onChange={event => change(viewer.user_id, event.target.value === 'add')}
              className="min-h-11 rounded-md bg-transparent">
              <option value="look">Can look</option>
              <option value="add">Can add</option>
            </select>
            <button type="button" disabled={disabled || busy} onClick={() => remove(viewer.user_id)}
              className="min-h-11 px-1 text-red-700" aria-label={'Remove ' + viewer.email}>Remove</button>
          </li>
        ))}
      </ul>
    </section>
  )
}
