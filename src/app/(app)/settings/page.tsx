import { Suspense } from 'react'
import { SubmitButton } from '@/components/submit-button'
import { isPersonal, sharingEnabled } from '@/lib/personal'
/**
 * Settings Page
 *
 * User settings including API key management.
 */

import { requireSessionUser } from '@/lib/auth'
import { logout } from '@/lib/auth/actions'
import { redirect } from 'next/navigation'
import { db } from '@/lib/db/client'
import { env } from '@/lib/env'
import { ApiKeyManager } from '@/components/api-key-manager'

export const dynamic = 'force-dynamic'

export default async function SettingsPage() {
  let user
  try {
    user = await requireSessionUser()
  } catch {
    redirect('/login')
  }

  // Calculate storage usage
  const storageUsedGB = Number(user.storage_used) / (1024 * 1024 * 1024)
  const storageLimitGB = Number(env.STORAGE_LIMIT_BYTES) / (1024 * 1024 * 1024)
  const storagePercent = (storageUsedGB / storageLimitGB) * 100

  return (
    <>
      {/* Header */}
      <div className="max-w-3xl flex flex-wrap gap-3 items-center justify-between mb-6">
        <h1 className="text-lg font-semibold text-gray-900">Settings</h1>
        {!isPersonal && (
          <form action={logout}>
            <SubmitButton
              className="action action-secondary"
            >
              Sign out
            </SubmitButton>
          </form>
        )}
      </div>

      <div className="max-w-3xl">
        {isPersonal ? (
          <section className="mb-6">
            <h2 className="text-xl font-semibold">Personal library</h2>
            {sharingEnabled ? (
              <p className="mt-2 text-sm text-stone-600">Signed in through Tailscale as <strong className="break-all">{user.email}</strong>. Your boards are private until you share them.</p>
            ) : (
            <p className="mt-2 text-sm text-stone-600">Images live in ~/.boardwalker/images on this computer. Local PostgreSQL stores your boards and edits.</p>
            )}
          </section>
        ) : (
        <section className="content-card mb-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Profile</h2>
          <div className="space-y-3">
            <div>
              <span className="text-sm text-gray-500">Email:</span>
              <span className="ml-2 text-gray-900">{user.email}</span>
            </div>
            {user.username && (
              <div>
                <span className="text-sm text-gray-500">Username:</span>
                <span className="ml-2 text-gray-900">@{user.username}</span>
              </div>
            )}
            <div>
              <span className="text-sm text-gray-500">User ID:</span>
              <span className="ml-2 text-gray-900 font-mono text-xs">{user.id}</span>
            </div>
          </div>
        </section>)}

        {/* Storage Section */}
        <section className="content-card mb-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Storage</h2>
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2 justify-between text-sm">
              <span className="text-gray-500">Used:</span>
              <span className="text-gray-900">{storageUsedGB.toFixed(2)} GB / {storageLimitGB.toFixed(0)} GB</span>
            </div>
            <div className="w-full bg-gray-200 rounded-full h-2">
              <div
                className="bg-accent h-2 rounded-full transition-all"
                style={{ width: `${Math.min(storagePercent, 100)}%` }}
              />
            </div>
            <p className="text-xs text-gray-500">
              {storagePercent.toFixed(1)}% of storage used
            </p>
          </div>
        </section>

        {!isPersonal && (
        <section className="content-card">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">API Keys</h2>
          <p className="text-sm text-gray-500 mb-4">
            API keys allow you to access Boardwalker programmatically. Keep them secret!
          </p>
          <Suspense fallback={<div role="status" aria-label="Loading API keys" className="loading-frame h-11 rounded-xl bg-stone-100" />}>
            <ApiKeys userId={user.id} />
          </Suspense>
        </section>)}
      </div>
    </>
  )
}

async function ApiKeys({ userId }: { userId: string }) {
  // Fetch user's API keys
  const apiKeys = await db.apiKey.findMany({
    select: {
      id: true,
      name: true,
      key_prefix: true,
      created_at: true,
      last_used_at: true,
      revoked_at: true,
    },
    where: { user_id: userId },
    orderBy: { created_at: 'desc' },
  })

  // Serialize API keys for client component
  const serializedKeys = apiKeys.map((key) => ({
    id: key.id,
    name: key.name,
    key_prefix: key.key_prefix,
    created_at: key.created_at.toISOString(),
    last_used_at: key.last_used_at?.toISOString() ?? null,
    revoked_at: key.revoked_at?.toISOString() ?? null,
  }))

  return <ApiKeyManager initialKeys={serializedKeys} />
}
