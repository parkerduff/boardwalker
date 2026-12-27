'use client'

import { usePersonalLibrary } from './library-mode'

/**
 * Board Menu Component
 * 
 * Dropdown menu for board actions: Edit, Share, Delete.
 */

import { useState, useRef, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useToast } from './toast'
import { BoardViewers } from './board-viewers'
import { Spinner } from './ui/spinner'

type Visibility = 'private' | 'public' | 'link_shared'

interface BoardMenuProps {
  boardId: string
  boardName: string
  initialName: string
  initialDescription: string | null
  initialVisibility: Visibility
}

export function BoardMenu({
  boardId,
  boardName,
  initialName,
  initialDescription,
  initialVisibility,
}: BoardMenuProps) {
  const personal = usePersonalLibrary()
  const router = useRouter()
  const { toast } = useToast()
  const menuRef = useRef<HTMLDivElement>(null)
  
  const [isOpen, setIsOpen] = useState(false)
  const [showEdit, setShowEdit] = useState(false)
  const [showShare, setShowShare] = useState(false)
  const [showDelete, setShowDelete] = useState(false)
  
  // Edit form state
  const [name, setName] = useState(initialName)
  const [description, setDescription] = useState(initialDescription ?? '')
  const [visibility, setVisibility] = useState<Visibility>(initialVisibility)
  const [isSubmitting, setIsSubmitting] = useState(false)
  
  // Share state
  const [shareLinks, setShareLinks] = useState<Array<{ id: string; name: string | null; token_prefix: string; created_at: string; revoked_at: string | null }>>([])
  const [newLinkUrl, setNewLinkUrl] = useState<string | null>(null)
  const [isLoadingShare, setIsLoadingShare] = useState(false)
  const [newLinkName, setNewLinkName] = useState('')

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        closeAll()
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAll()
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  const closeAll = () => {
    setIsOpen(false)
    setShowEdit(false)
    setShowShare(false)
    setShowDelete(false)
  }

  const handleEditSubmit = async (e: React.FormEvent) => {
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
          visibility: personal ? undefined : visibility,
        }),
      })
      if (!res.ok) throw new Error('Failed to update')
      toast({ message: 'Board updated', type: 'success' })
      closeAll()
      router.refresh()
    } catch {
      toast({ message: 'Failed to update', type: 'error' })
    } finally {
      setIsSubmitting(false)
    }
  }

  const fetchShareLinks = async () => {
    setIsLoadingShare(true)
    try {
      const res = await fetch(`/api/boards/${boardId}/share-links`)
      if (!res.ok) throw new Error()
      const data = await res.json()
      setShareLinks(data.data)
    } catch {
      toast({ message: 'Failed to load links', type: 'error' })
    } finally {
      setIsLoadingShare(false)
    }
  }

  const handleCreateShareLink = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsLoadingShare(true)
    try {
      const res = await fetch(`/api/boards/${boardId}/share-links`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newLinkName.trim() || null }),
      })
      if (!res.ok) throw new Error('Failed to create share link')
      const data = await res.json()
      setNewLinkUrl(data.data.share_url)
      setNewLinkName('')
      fetchShareLinks()
      toast({ message: 'Share link created!', type: 'success' })
    } catch {
      toast({ message: 'Failed to create share link', type: 'error' })
    } finally {
      setIsLoadingShare(false)
    }
  }

  const handleRevokeLink = async (linkId: string) => {
    try {
      const res = await fetch(`/api/boards/${boardId}/share-links/${linkId}`, {
        method: 'DELETE',
      })
      if (!res.ok) throw new Error('Failed to revoke')
      setNewLinkUrl(null)
      toast({ message: 'Link revoked', type: 'success' })
      fetchShareLinks()
    } catch {
      toast({ message: 'Failed to revoke link', type: 'error' })
    }
  }

  const handleCopyLink = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link)
      toast({ message: 'Link copied!', type: 'success' })
    } catch {
      toast({ message: 'Failed to copy link', type: 'error' })
    }
  }

  const handleDelete = async () => {
    setIsSubmitting(true)
    try {
      const res = await fetch(`/api/boards/${boardId}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('Failed to delete')
      toast({ message: 'Board deleted', type: 'success' })
      router.push('/dashboard')
      router.refresh()
    } catch {
      toast({ message: 'Failed to delete', type: 'error' })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div ref={menuRef} className="relative">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="max-md:size-11 max-md:grid max-md:place-items-center max-md:rounded-full max-md:text-zinc-900 p-2 rounded-md text-gray-500 hover:text-gray-700 hover:bg-gray-100 transition-colors"
        aria-label="Board options"
      >
        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
          <circle cx="6" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="18" cy="12" r="2" />
        </svg>
      </button>

      {isOpen && !showEdit && !showShare && !showDelete && (
        <div className="absolute right-0 top-10 z-50 w-40 bg-white rounded-lg shadow-xl py-1 overflow-hidden">
          <button
            onClick={() => {
              setVisibility(initialVisibility)
              setName(initialName)
              setDescription(initialDescription ?? '')
              setShowEdit(true)
            }}
            className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
          >
            Edit board
          </button>
          {!personal && (
            <button
              onClick={() => {
                setShowShare(true)
                setShareLinks([])
                setNewLinkUrl(null)
                setNewLinkName('')
                if (initialVisibility !== 'private') fetchShareLinks()
              }}
              className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
            >
              Share
            </button>
          )}
          <button
            onClick={() => setShowDelete(true)}
            className="w-full px-4 py-2 text-left text-sm text-red-600 hover:bg-red-50"
          >
            Delete
          </button>
        </div>
      )}

      {/* Edit Modal */}
      {showEdit && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-end md:items-center justify-center md:p-4"
          onClick={closeAll}
        >
          <form
            role="dialog"
            aria-labelledby="edit-board-heading"
            onSubmit={handleEditSubmit}
            className="w-full max-w-md max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-3xl md:rounded-2xl bg-white shadow-xl px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] md:pb-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 bg-white grid grid-cols-[1fr_auto_1fr] items-center py-2">
              <button type="button" autoFocus onClick={closeAll} disabled={isSubmitting}
                className="justify-self-start h-11 pr-2 text-sm text-stone-600">
                Cancel
              </button>
              <h3 id="edit-board-heading" className="font-semibold text-stone-900">Edit board</h3>
              <button type="submit" disabled={isSubmitting || !name.trim()}
                className="justify-self-end h-11 pl-2 text-sm font-semibold text-stone-950 disabled:opacity-40 flex items-center gap-1">
                {isSubmitting && <Spinner className="size-4" />}
                Save
              </button>
            </div>
            <div className="rounded-2xl bg-stone-100 divide-y divide-stone-200">
              <label className="block px-4 py-3 text-xs font-medium text-stone-600">
                Name
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="block w-full bg-transparent focus-visible:ring-2 focus-visible:ring-stone-500 rounded pt-1 text-base font-normal text-stone-950"
                />
              </label>
              <label className="block px-4 py-3 text-xs font-medium text-stone-600">
                Description
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional"
                  rows={2}
                  className="block w-full bg-transparent focus-visible:ring-2 focus-visible:ring-stone-500 rounded resize-none pt-1 text-base font-normal text-stone-950"
                />
              </label>
            </div>
            {!personal && (
              <label className="mt-3 flex items-center justify-between gap-2 rounded-2xl bg-stone-100 pl-4 pr-3 text-sm font-medium text-stone-700">
                Visibility
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as Visibility)}
                  className="min-w-0 h-12 flex-1 text-right bg-transparent focus-visible:ring-2 focus-visible:ring-stone-500 rounded text-stone-950"
                >
                  <option value="private">Private</option>
                  <option value="public">Public</option>
                  <option value="link_shared">Link only</option>
                </select>
              </label>
            )}
            {!personal && visibility !== initialVisibility && (
              <p className="mt-3 text-sm text-stone-600">
                {visibility === 'private'
                  ? 'All share links will be revoked. Previously invited viewers will regain access.'
                  : visibility === 'public'
                    ? 'Anyone can view this board. Saved links will work again if you return to Link only.'
                    : 'Everyone except you needs a share link, including previously invited viewers. Existing active links work again.'}
              </p>
            )}
          </form>
        </div>
      )}

      {/* Share Modal */}
      {showShare && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={closeAll}>
          <div className="bg-white rounded-lg shadow-xl w-full max-w-md max-h-[90dvh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-6 py-4 border-b">
              <h3 className="text-lg font-medium text-gray-900">Share board</h3>
              <button aria-label="Close sharing" onClick={closeAll} className="text-gray-400 hover:text-gray-600">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto flex-1">
              <div className="text-sm text-stone-700 mb-4">
                {initialVisibility === 'public' ? (
                  <p>Anyone can view this board without signing in. Saved share links resume if you return to Link only.</p>
                ) : initialVisibility === 'private' ? (
                  <p>Only you and invited viewers can open this board. Viewers sign in and find it under Shared with me.</p>
                ) : (
                  <p>Anyone with an active link can view this board. Each link works until revoked or you switch to Private.</p>
                )}
                {initialVisibility !== 'link_shared' && (
                  <button onClick={() => handleCopyLink(window.location.origin + '/boards/' + boardId)}
                    className="mt-3 rounded-md bg-teal-700 px-4 py-2 font-medium text-white">
                    Copy board URL
                  </button>
                )}
              </div>

              {/* New link created */}
              {newLinkUrl && (
                <div className="mb-4 p-3 bg-green-50 border border-green-200 rounded-lg">
                  <p className="text-sm text-green-800 mb-2 font-medium">Link created! Copy it now:</p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newLinkUrl}
                      readOnly
                      className="flex-1 text-xs font-mono bg-white border rounded px-2 py-1"
                    />
                    <button
                      onClick={() => handleCopyLink(newLinkUrl)}
                      className="text-sm text-green-600 hover:text-green-800 font-medium"
                    >
                      Copy
                    </button>
                  </div>
                  <button onClick={() => setNewLinkUrl(null)} className="mt-2 text-xs text-gray-500">
                    Dismiss
                  </button>
                </div>
              )}

              {/* Create new link */}
              {initialVisibility === 'link_shared' && (
                <form onSubmit={handleCreateShareLink} className="flex gap-2 mb-4">
                  <input
                    type="text"
                    value={newLinkName}
                    onChange={(e) => setNewLinkName(e.target.value)}
                    placeholder="Link name (optional)"
                    maxLength={100}
                    className="flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={isLoadingShare}
                    className="rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
                  >
                    Create
                  </button>
                </form>
              )}

              {/* Existing links */}
              {initialVisibility === 'private' || (initialVisibility === 'public' && !shareLinks.length) ? null : isLoadingShare && shareLinks.length === 0 ? (
                <p className="text-sm text-gray-500">Loading...</p>
              ) : shareLinks.length === 0 ? (
                <p className="text-sm text-gray-500">No share links yet. Create one above.</p>
              ) : (
                <div className="space-y-2">
                  {shareLinks.filter(l => !l.revoked_at).map((link) => (
                    <div key={link.id} className="flex items-center justify-between p-3 rounded-lg border border-gray-200 bg-gray-50">
                      <div>
                        <p className="text-sm font-medium text-gray-900">{link.name || 'Unnamed link'}</p>
                        <p className="text-xs text-gray-500">
                          <span className="font-mono">{link.token_prefix}...</span>
                          <span className="mx-1">·</span>
                          {new Date(link.created_at).toLocaleDateString()}
                        </p>
                      </div>
                      <button
                        onClick={() => handleRevokeLink(link.id)}
                        className="text-sm text-red-600 hover:text-red-800"
                      >
                        Revoke
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <BoardViewers boardId={boardId} active={initialVisibility === 'private'} />
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {showDelete && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={closeAll}>
          <div className="bg-white rounded-lg shadow-xl max-h-[90dvh] overflow-y-auto p-4 sm:p-6 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-medium text-gray-900 mb-2">Delete Board</h3>
            <p className="text-sm text-gray-600 mb-4">
              Move &ldquo;{boardName}&rdquo; to Trash? You can restore it{personal ? ' from Trash' : ' for 30 days'}.
            </p>
            <div className="flex gap-2">
              <button
                onClick={handleDelete}
                disabled={isSubmitting}
                className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50 flex items-center gap-2"
              >
                {isSubmitting && <Spinner className="w-4 h-4" />}
                {isSubmitting ? 'Deleting...' : 'Delete'}
              </button>
              <button onClick={closeAll} className="rounded-md border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
