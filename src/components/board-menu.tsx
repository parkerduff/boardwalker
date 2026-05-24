'use client'

/**
 * Board Menu Component
 * 
 * Dropdown menu for board actions: Edit, Share, Delete.
 */

import { useState, useRef, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useToast } from './toast'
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
          visibility,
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
      if (res.ok) {
        const data = await res.json()
        setShareLinks(data.data || [])
      }
    } catch {
      console.error('Failed to fetch share links')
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
      toast({ message: 'Link revoked', type: 'success' })
      fetchShareLinks()
    } catch {
      toast({ message: 'Failed to revoke link', type: 'error' })
    }
  }

  const handleCopyLink = (link: string) => {
    navigator.clipboard.writeText(link)
    toast({ message: 'Link copied!', type: 'success' })
  }

  const handleDelete = async () => {
    setIsSubmitting(true)
    try {
      const res = await fetch(`/api/boards/${boardId}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('Failed to delete')
      toast({ message: 'Board deleted', type: 'success' })
      router.push('/dashboard')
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
        className="p-2 rounded-md text-gray-500 hover:text-gray-700 hover:bg-gray-100 transition-colors"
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
            onClick={() => setShowEdit(true)}
            className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
          >
            Edit board
          </button>
          <button
            onClick={() => {
              setShowShare(true)
              fetchShareLinks()
            }}
            className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
          >
            Share
          </button>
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
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={closeAll}>
          <form
            onSubmit={handleEditSubmit}
            className="bg-white rounded-lg shadow-xl p-6 w-full max-w-md"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-medium text-gray-900 mb-4">Edit Board</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700">Name *</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">Description</label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Visibility</label>
                <div className="space-y-2">
                  {(['private', 'public', 'link_shared'] as const).map((v) => (
                    <label key={v} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        checked={visibility === v}
                        onChange={() => setVisibility(v)}
                        className="accent-teal-600"
                      />
                      <span className="text-sm">
                        {v === 'private' && 'Private — Only you'}
                        {v === 'public' && 'Public — Anyone'}
                        {v === 'link_shared' && 'Link only'}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <div className="flex gap-2 mt-6">
              <button
                type="submit"
                disabled={isSubmitting}
                className="rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50 flex items-center gap-2"
              >
                {isSubmitting && <Spinner className="w-4 h-4" />}
                {isSubmitting ? 'Saving...' : 'Save'}
              </button>
              <button type="button" onClick={closeAll} className="rounded-md border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Share Modal */}
      {showShare && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={closeAll}>
          <div className="bg-white rounded-lg shadow-xl w-full max-w-md max-h-[80vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-6 py-4 border-b">
              <h3 className="text-lg font-medium text-gray-900">Share Links</h3>
              <button onClick={closeAll} className="text-gray-400 hover:text-gray-600">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1">
              {/* Visibility check */}
              {visibility !== 'link_shared' && (
                <div className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg">
                  <p className="text-sm text-amber-800">
                    Share links require <strong>Link Shared</strong> visibility. 
                    Change visibility in Edit to enable sharing.
                  </p>
                </div>
              )}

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
              {visibility === 'link_shared' && (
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
              {visibility !== 'link_shared' ? null : isLoadingShare && shareLinks.length === 0 ? (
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
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {showDelete && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={closeAll}>
          <div className="bg-white rounded-lg shadow-xl p-6 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-medium text-gray-900 mb-2">Delete Board</h3>
            <p className="text-sm text-gray-600 mb-4">
              Are you sure you want to delete &ldquo;{boardName}&rdquo;? This cannot be undone.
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
