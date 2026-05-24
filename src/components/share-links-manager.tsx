'use client'

/**
 * Share Links Manager Component
 *
 * Create and manage share links for link_shared boards.
 */

import { useState, useEffect, useCallback } from 'react'
import { useToast } from './toast'

interface ShareLink {
  id: string
  name: string | null
  token_prefix: string
  created_at: string
  revoked_at: string | null
}

interface ShareLinksManagerProps {
  boardId: string
  visibility: string
}

export function ShareLinksManager({ boardId, visibility }: ShareLinksManagerProps) {
  const { toast } = useToast()
  const [isOpen, setIsOpen] = useState(false)
  const [links, setLinks] = useState<ShareLink[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [newLinkName, setNewLinkName] = useState('')
  const [isCreating, setIsCreating] = useState(false)
  const [newLinkUrl, setNewLinkUrl] = useState<string | null>(null)

  const fetchLinks = useCallback(async () => {
    setIsLoading(true)
    try {
      const res = await fetch(`/api/boards/${boardId}/share-links`)
      if (res.ok) {
        const data = await res.json()
        setLinks(data.data || [])
      }
    } catch (err) {
      console.error('Failed to fetch share links:', err)
    } finally {
      setIsLoading(false)
    }
  }, [boardId])

  useEffect(() => {
    if (isOpen) {
      fetchLinks()
    }
  }, [isOpen, fetchLinks])

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsCreating(true)
    
    try {
      const res = await fetch(`/api/boards/${boardId}/share-links`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newLinkName.trim() || null }),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error?.message || 'Failed to create link')
      }

      setNewLinkUrl(data.data.share_url)
      setNewLinkName('')
      fetchLinks()
      toast({ message: 'Share link created!', type: 'success' })
    } catch (err) {
      toast({
        message: err instanceof Error ? err.message : 'Failed to create link',
        type: 'error',
      })
    } finally {
      setIsCreating(false)
    }
  }

  const handleRevoke = async (linkId: string) => {
    try {
      const res = await fetch(`/api/boards/${boardId}/share-links/${linkId}`, {
        method: 'DELETE',
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error?.message || 'Failed to revoke link')
      }

      toast({ message: 'Share link revoked', type: 'success' })
      fetchLinks()
    } catch (err) {
      toast({
        message: err instanceof Error ? err.message : 'Failed to revoke',
        type: 'error',
      })
    }
  }

  const copyToClipboard = (url: string) => {
    navigator.clipboard.writeText(url)
    toast({ message: 'Link copied to clipboard!', type: 'success' })
  }

  if (visibility !== 'link_shared') {
    return null
  }

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        className="text-sm text-blue-600 hover:text-blue-800"
      >
        Share Links
      </button>
    )
  }

  return (
    <div className="bg-white rounded-lg shadow p-6 mb-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-medium text-gray-900">Share Links</h3>
        <button
          onClick={() => setIsOpen(false)}
          className="text-sm text-gray-500 hover:text-gray-700"
        >
          Close
        </button>
      </div>

      {/* New link URL display */}
      {newLinkUrl && (
        <div className="mb-4 p-3 bg-green-50 border border-green-200 rounded-lg">
          <p className="text-sm text-green-800 mb-2">
            <strong>New link created!</strong> Copy it now — you won&apos;t see it again:
          </p>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={newLinkUrl}
              readOnly
              className="flex-1 text-sm font-mono bg-white border rounded px-2 py-1"
            />
            <button
              onClick={() => copyToClipboard(newLinkUrl)}
              className="text-sm text-green-600 hover:text-green-800 font-medium"
            >
              Copy
            </button>
          </div>
          <button
            onClick={() => setNewLinkUrl(null)}
            className="mt-2 text-xs text-gray-500 hover:text-gray-700"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Create new link */}
      <form onSubmit={handleCreate} className="flex gap-2 mb-4">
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
          disabled={isCreating}
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {isCreating ? 'Creating...' : 'Create Link'}
        </button>
      </form>

      {/* Existing links */}
      {isLoading ? (
        <p className="text-sm text-gray-500">Loading links...</p>
      ) : links.length === 0 ? (
        <p className="text-sm text-gray-500">No share links yet.</p>
      ) : (
        <div className="space-y-2">
          {links.map((link) => (
            <div
              key={link.id}
              className={`flex items-center justify-between p-3 rounded-lg border ${
                link.revoked_at ? 'bg-gray-50 border-gray-200' : 'bg-white border-gray-300'
              }`}
            >
              <div>
                <p className={`text-sm font-medium ${link.revoked_at ? 'text-gray-400 line-through' : 'text-gray-900'}`}>
                  {link.name || 'Unnamed link'}
                </p>
                <p className="text-xs text-gray-500">
                  <span className="font-mono">{link.token_prefix}...</span>
                  <span className="mx-2">·</span>
                  Created {new Date(link.created_at).toLocaleDateString()}
                  {link.revoked_at && (
                    <>
                      <span className="mx-2">·</span>
                      <span className="text-red-500">Revoked</span>
                    </>
                  )}
                </p>
              </div>
              {!link.revoked_at && (
                <button
                  onClick={() => handleRevoke(link.id)}
                  className="text-sm text-red-600 hover:text-red-800"
                >
                  Revoke
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
