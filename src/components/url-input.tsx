'use client'

/**
 * URL Input Component
 *
 * Create a tile from a URL (image URL or page URL).
 */

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useToast } from './toast'

interface UrlInputProps {
  boardId?: string
}

export function UrlInput({ boardId }: UrlInputProps) {
  const router = useRouter()
  const { toast } = useToast()
  const [url, setUrl] = useState('')
  const [isLoading, setIsLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    if (!url.trim()) return

    // Basic URL validation
    try {
      new URL(url.trim())
    } catch {
      toast({ message: 'Please enter a valid URL', type: 'error' })
      return
    }

    setIsLoading(true)

    try {
      const res = await fetch('/api/tiles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          url: url.trim(),
          ...(boardId && { board_id: boardId }),
        }),
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error?.message || 'Failed to create tile')
      }

      toast({ message: 'Tile created from URL!', type: 'success' })
      setUrl('')
      router.refresh()
    } catch (err) {
      toast({
        message: err instanceof Error ? err.message : 'Failed to create tile',
        type: 'error',
      })
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex gap-2">
      <input
        type="url"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="Paste image or page URL..."
        className="flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
        disabled={isLoading}
      />
      <button
        type="submit"
        disabled={isLoading || !url.trim()}
        className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
      >
        {isLoading ? 'Creating...' : 'Add from URL'}
      </button>
    </form>
  )
}
