'use client'

/**
 * Tile Share Toggle Component
 *
 * Toggle for enabling/disabling public link sharing on a tile.
 */

import { useState } from 'react'
import { useToast } from './toast'

interface TileShareToggleProps {
  tileId: string
  initialVisibility: 'private' | 'public'
}

export function TileShareToggle({ tileId, initialVisibility }: TileShareToggleProps) {
  const { toast } = useToast()
  const [visibility, setVisibility] = useState<'private' | 'public'>(initialVisibility)
  const [isLoading, setIsLoading] = useState(false)
  const [copied, setCopied] = useState(false)

  const shareUrl = typeof window !== 'undefined' ? `${window.location.origin}/tiles/${tileId}` : ''

  const handleToggle = async () => {
    const newVisibility = visibility === 'public' ? 'private' : 'public'
    setIsLoading(true)
    try {
      const res = await fetch(`/api/tiles/${tileId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visibility: newVisibility }),
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error?.message || 'Failed to update')
      }

      setVisibility(newVisibility)
      toast({
        message: newVisibility === 'public' ? 'Tile is public' : 'Tile follows board access',
        type: 'success',
      })
    } catch (err) {
      toast({
        message: err instanceof Error ? err.message : 'Failed to update',
        type: 'error',
      })
    } finally {
      setIsLoading(false)
    }
  }

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      toast({ message: 'Link copied!', type: 'success' })
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast({ message: 'Failed to copy', type: 'error' })
    }
  }

  return (
    <div className="border-t pt-4 mt-4">
      <h3 className="text-sm font-medium text-gray-500 mb-2">Share</h3>
      
      <label className="flex items-center justify-between cursor-pointer min-h-11 mb-3">
        <span className="text-sm text-gray-700">Make tile public</span>
        <button
          onClick={handleToggle}
          disabled={isLoading}
          role="switch"
          aria-checked={visibility === 'public'}
          className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
            visibility === 'public' ? 'bg-teal-600' : 'bg-gray-200'
          } ${isLoading ? 'opacity-50' : ''}`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
              visibility === 'public' ? 'translate-x-[18px]' : 'translate-x-0.5'
            }`}
          />
        </button>
      </label>

      <p className="mb-2 text-xs text-stone-600">
        When off, board access still applies. A tile on any public board stays public.
      </p>
      {visibility === 'public' && (
        <div className="space-y-2">
          <p className="text-xs text-gray-500">
            Anyone can view this tile at its normal URL.
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              readOnly
              value={shareUrl}
              className="min-w-0 min-h-11 flex-1 px-3 py-1.5 text-sm bg-gray-50 border border-gray-200 rounded truncate"
            />
            <button
              onClick={handleCopyLink}
              className="px-3 py-1.5 text-sm bg-stone-900 text-white rounded-xl hover:bg-stone-700 transition-colors"
            >
              {copied ? 'Copied!' : 'Copy'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
