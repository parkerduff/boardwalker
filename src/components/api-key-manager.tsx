'use client'

/**
 * API Key Manager Component
 *
 * Create and manage API keys with copy functionality.
 */

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Sheet } from './ui/sheet'
import { useToast } from './toast'

interface ApiKey {
  id: string
  name: string
  key_prefix: string
  created_at: string
  last_used_at: string | null
  revoked_at: string | null
}

interface ApiKeyManagerProps {
  initialKeys: ApiKey[]
}

export function ApiKeyManager({ initialKeys }: ApiKeyManagerProps) {
  const router = useRouter()
  const { toast } = useToast()
  const createButton = useRef<HTMLButtonElement>(null)
  const [newKeyName, setNewKeyName] = useState('')
  const [isCreating, setIsCreating] = useState(false)
  const [newRawKey, setNewRawKey] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [showRevoked, setShowRevoked] = useState(false)

  const activeKeys = initialKeys.filter((k) => !k.revoked_at)
  const revokedKeys = initialKeys.filter((k) => k.revoked_at)

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newKeyName.trim()) return

    setIsCreating(true)
    try {
      const res = await fetch('/api/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newKeyName.trim() }),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error?.message || 'Failed to create key')
      }

      setNewRawKey(data.data.key)
      setNewKeyName('')
      router.refresh()
      toast({ message: 'API key created!', type: 'success' })
    } catch (err) {
      toast({
        message: err instanceof Error ? err.message : 'Failed to create key',
        type: 'error',
      })
    } finally {
      setIsCreating(false)
    }
  }

  const handleRevoke = async (keyId: string) => {
    try {
      const res = await fetch(`/api/keys/${keyId}`, {
        method: 'DELETE',
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error?.message || 'Failed to revoke key')
      }

      toast({ message: 'API key revoked', type: 'success' })
      router.refresh()
    } catch (err) {
      toast({
        message: err instanceof Error ? err.message : 'Failed to revoke',
        type: 'error',
      })
    }
  }

  const copyToClipboard = async () => {
    if (!newRawKey) return
    try {
      await navigator.clipboard.writeText(newRawKey)
      setCopied(true)
      toast({ message: 'Copied to clipboard!', type: 'success' })
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast({ message: 'Select the key and copy it manually.', type: 'error' })
    }
  }

  const dismissKeyModal = () => {
    setNewRawKey(null)
    setCopied(false)
  }

  return (
    <div>
      {/* New Key Modal */}
      {newRawKey && (
        <Sheet label="API key created" returnFocus={createButton}>
          <div className="mobile-sheet bg-white rounded-lg shadow-xl max-w-lg w-full p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-2">
              API Key Created
            </h3>
            <p className="text-sm text-gray-600 mb-4">
              Copy your API key now. You won&apos;t be able to see it again!
            </p>
            
            <div className="bg-gray-100 rounded-lg p-4 mb-4">
              <code className="text-sm font-mono break-all text-gray-900">
                {newRawKey}
              </code>
            </div>

            <div className="flex gap-3">
              <button
                onClick={copyToClipboard}
                className={`action flex-1 ${
                  copied
                    ? 'bg-green-600 text-white'
                    : 'action-primary'
                }`}
              >
                {copied ? '✓ Copied!' : 'Copy to Clipboard'}
              </button>
              <button
                onClick={dismissKeyModal}
                className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Done
              </button>
            </div>

            <p className="mt-4 text-xs text-gray-500">
              This key will only be shown once. Make sure to copy it now.
            </p>
          </div>
        </Sheet>
      )}

      {/* Create new key form */}
      <form onSubmit={handleCreate} className="flex max-sm:flex-col gap-2 mb-6">
        <input
          type="text"
          value={newKeyName}
          onChange={(e) => setNewKeyName(e.target.value)}
          aria-label="Key name"
          placeholder="Key name (e.g., 'My Script')"
          className="min-w-0 min-h-11 flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          required
          maxLength={100}
        />
        <button
          ref={createButton}
          type="submit"
          disabled={isCreating}
          className="action action-primary"
        >
          {isCreating ? 'Creating...' : 'Create Key'}
        </button>
      </form>

      {/* List of active keys */}
      {activeKeys.length === 0 ? (
        <p className="text-sm text-gray-500">No active API keys.</p>
      ) : (
        <div className="space-y-3">
          {activeKeys.map((key) => (
            <div
              key={key.id}
              className="flex flex-wrap gap-2 items-center justify-between p-3 rounded-lg border [overflow-wrap:anywhere] bg-white border-gray-300"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-medium text-gray-900">{key.name}</span>
                </div>
                <div className="text-xs text-gray-500 mt-1">
                  <span className="font-mono">{key.key_prefix}...</span>
                  <span className="mx-2">·</span>
                  <span>Created {new Date(key.created_at).toLocaleDateString()}</span>
                  {key.last_used_at && (
                    <>
                      <span className="mx-2">·</span>
                      <span>Last used {new Date(key.last_used_at).toLocaleDateString()}</span>
                    </>
                  )}
                </div>
              </div>
              <button
                onClick={() => handleRevoke(key.id)}
                className="action action-danger"
              >
                Revoke
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Revoked keys section */}
      {revokedKeys.length > 0 && (
        <div className="mt-4">
          <button
            onClick={() => setShowRevoked(!showRevoked)}
            className="flex min-h-11 items-center gap-1 text-sm text-stone-600 hover:text-stone-800"
          >
            <svg
              className={`w-4 h-4 transition-transform ${showRevoked ? 'rotate-90' : ''}`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
            {revokedKeys.length} revoked key{revokedKeys.length !== 1 ? 's' : ''}
          </button>
          
          {showRevoked && (
            <div className="mt-3 space-y-3">
              {revokedKeys.map((key) => (
                <div
                  key={key.id}
                  className="flex flex-wrap gap-2 items-center justify-between p-3 rounded-lg border [overflow-wrap:anywhere] bg-gray-50 border-gray-200"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-gray-400 line-through">{key.name}</span>
                      <span className="text-xs text-red-600 bg-red-50 px-2 py-0.5 rounded">Revoked</span>
                    </div>
                    <div className="text-xs text-gray-400 mt-1">
                      <span className="font-mono">{key.key_prefix}...</span>
                      <span className="mx-2">·</span>
                      <span>Revoked {new Date(key.revoked_at!).toLocaleDateString()}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="mt-4 p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
        <p className="text-sm text-yellow-800">
          <strong>Note:</strong> API keys are shown only once when created. If you lose a key, revoke it and create a new one.
        </p>
      </div>
    </div>
  )
}
