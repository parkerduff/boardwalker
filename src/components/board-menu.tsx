'use client'

import { TitlePreference } from './gallery-preferences'
import { BoardFields } from './board-fields'
import { usePersonalLibrary, useSharing } from './library-mode'

/**
 * Board Menu Component
 * 
 * Dropdown menu for board actions: Edit, Share, Delete.
 */

import { useState, useRef, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Sheet } from './ui/sheet'
import { useToast } from './toast'
import { BoardViewers } from './board-viewers'
import { Spinner } from './ui/spinner'
import { useTilePicker } from './use-tile-picker'
import { CreateTileWizard } from './lazy-create-tile-wizard'

type Visibility = 'private' | 'public' | 'link_shared'

interface BoardMenuProps {
  boardId: string
  boardName: string
  initialName: string
  initialDescription: string | null
  initialVisibility: Visibility
  /** False for people who can add tiles to someone else's board. */
  canManage?: boolean
}

export function BoardMenu({
  boardId,
  boardName,
  initialName,
  initialDescription,
  initialVisibility,
  canManage = true,
}: BoardMenuProps) {
  const personal = usePersonalLibrary()
  const sharing = useSharing()
  const router = useRouter()
  const { toast } = useToast()
  const picker = useTilePicker()
  const trigger = useRef<HTMLButtonElement>(null)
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
    if (!isOpen || showEdit || showShare || showDelete) return
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        closeAll()
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeAll()
        trigger.current?.focus()
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, showEdit, showShare, showDelete])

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
          visibility: sharing ? visibility : undefined,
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
    setIsSubmitting(true)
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
      setIsSubmitting(false)
    }
  }

  const handleRevokeLink = async (linkId: string) => {
    setIsSubmitting(true)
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
    } finally {
      setIsSubmitting(false)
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
        ref={trigger}
        onClick={() => setIsOpen(!isOpen)}
        className="max-md:size-11 max-md:grid max-md:place-items-center max-md:rounded-full max-md:text-zinc-900 p-2 rounded-md text-gray-500 hover:text-gray-700 hover:bg-gray-100 transition-colors"
        aria-label="Board options" aria-expanded={isOpen && !showEdit && !showShare && !showDelete}
      >
        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
          <circle cx="6" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="18" cy="12" r="2" />
        </svg>
      </button>

      {isOpen && !showEdit && !showShare && !showDelete && (
        <div className="tile-actions absolute right-0 top-12 z-50 max-h-[70dvh] overflow-auto">
          <button
            onClick={() => {
              closeAll()
              picker.openLink(boardId)
            }}
            className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
          >
            Save from link
          </button>
          <TitlePreference onSelect={closeAll} />
          {canManage && <>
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
          {sharing && (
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
          </>}
        </div>
      )}

      {picker.selection && (
        <CreateTileWizard
          boards={[{ id: boardId, name: boardName }]}
          preselectedBoardId={boardId}
          onClose={picker.close}
        />
      )}

      {/* Edit Modal */}
      {showEdit && (
        <Sheet label="Edit board" returnFocus={trigger} onDismiss={isSubmitting ? undefined : closeAll}>
          <form
            onSubmit={handleEditSubmit}
            className="mobile-sheet w-full max-w-md max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-3xl md:rounded-2xl bg-white shadow-xl px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] md:pb-5"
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
            <BoardFields
              name={name}
              setName={setName}
              description={description}
              setDescription={setDescription}
              visibility={visibility}
              setVisibility={setVisibility}
            />
            {sharing && visibility !== initialVisibility && (
              <p className="mt-3 text-sm text-stone-600">
                {visibility === 'private'
                  ? 'All share links will be revoked. People you invited can open it again.'
                  : visibility === 'public'
                    ? (personal ? 'Everyone who can open this Boardwalker' : 'Anyone') + ' can view this board. Saved links will work again if you return to Link only.'
                    : 'People need a share link, except you and anyone you let add tiles. Existing active links work again.'}
              </p>
            )}
          </form>
        </Sheet>
      )}

      {/* Share Modal */}
      {showShare && (
        <Sheet label="Share board" returnFocus={trigger} onDismiss={isSubmitting ? undefined : closeAll}>
          <div className="mobile-sheet bg-white rounded-lg shadow-xl w-full max-w-md max-h-[90dvh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-6 py-4 border-b">
              <h3 className="text-lg font-medium text-gray-900">Share board</h3>
              <button aria-label="Close sharing" disabled={isSubmitting} onClick={closeAll} className="text-gray-400 hover:text-gray-600">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto flex-1">
              <div className="text-sm text-stone-700 mb-4">
                {initialVisibility === 'public' ? (
                  <p>{personal ? 'Everyone who can open this Boardwalker can view this board.' : 'Anyone can view this board without signing in.'} Saved share links resume if you return to Link only.</p>
                ) : initialVisibility === 'private' ? (
                  <p>Only you and people you invite can open this board.{personal ? ' They find it with their own boards.' : ' They sign in and find it under Shared with me.'}</p>
                ) : (
                  <p>{personal ? 'Anyone who can open this Boardwalker and has an active link' : 'Anyone with an active link'} can view this board. Each link works until revoked or you switch to Private.</p>
                )}
                {initialVisibility !== 'link_shared' && (
                  <button onClick={() => handleCopyLink(window.location.origin + '/boards/' + boardId)}
                    className="action action-primary">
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
                      aria-label="Share link" readOnly
                      className="min-w-0 min-h-11 flex-1 text-xs font-mono bg-white border rounded px-2 py-1"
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
                <form onSubmit={handleCreateShareLink} className="flex max-sm:flex-col gap-2 mb-4">
                  <input
                    type="text"
                    value={newLinkName}
                    onChange={(e) => setNewLinkName(e.target.value)}
                    aria-label="Link name"
                    placeholder="Link name (optional)"
                    maxLength={100}
                    className="min-w-0 min-h-11 flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={isLoadingShare || isSubmitting}
                    className="action action-primary"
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
                    <div key={link.id} className="flex flex-wrap gap-2 items-center justify-between p-3 rounded-lg border [overflow-wrap:anywhere] border-gray-200 bg-gray-50">
                      <div>
                        <p className="text-sm font-medium text-gray-900">{link.name || 'Unnamed link'}</p>
                        <p className="text-xs text-gray-500">
                          <span className="font-mono">{link.token_prefix}...</span>
                          <span className="mx-1">·</span>
                          {new Date(link.created_at).toLocaleDateString()}
                        </p>
                      </div>
                      <button
                        disabled={isLoadingShare || isSubmitting}
                        onClick={() => handleRevokeLink(link.id)}
                        className="action action-danger"
                      >
                        Revoke
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <BoardViewers disabled={isSubmitting} onSaving={setIsSubmitting} boardId={boardId} isPrivate={initialVisibility === 'private'} />
            </div>
          </div>
        </Sheet>
      )}

      {/* Delete Confirmation */}
      {showDelete && (
        <Sheet label="Delete board" returnFocus={trigger} onDismiss={isSubmitting ? undefined : closeAll}>
          <div className="mobile-sheet bg-white rounded-lg shadow-xl max-h-[90dvh] overflow-y-auto p-4 sm:p-6 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-medium text-gray-900 mb-2">Delete Board</h3>
            <p className="text-sm text-gray-600 mb-4">
              Move &ldquo;{boardName}&rdquo; to Trash? You can restore it{personal ? ' from Trash' : ' for 30 days'}.
            </p>
            <div className="flex gap-2">
              <button disabled={isSubmitting} onClick={closeAll} className="action action-secondary">
                Cancel
              </button>
              <button
                onClick={handleDelete}
                disabled={isSubmitting}
                className="action action-danger"
              >
                {isSubmitting && <Spinner className="w-4 h-4" />}
                {isSubmitting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </Sheet>
      )}
    </div>
  )
}
