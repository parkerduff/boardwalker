import { cookies } from 'next/headers'
import { Suspense } from 'react'
import { isPersonal, sharingEnabled } from '@/lib/personal'
/**
 * App Layout
 *
 * Persistent shell for authenticated app routes.
 * Sidebar, header, and search bar stay rendered across navigation.
 */

import { LibraryModeProvider } from '@/components/library-mode'
import { Sidebar } from '@/components/sidebar'
import { isTestAuthBypassEnabled } from '@/lib/env'
import { hasSessionCookieForPrefetch } from '@/lib/supabase/server'

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const prefetchAccount = isPersonal || isTestAuthBypassEnabled() ||
    hasSessionCookieForPrefetch(await cookies())

  return (
    <LibraryModeProvider personal={isPersonal} sharing={sharingEnabled}>
      <div className="min-h-screen bg-bg">
        <Sidebar prefetchAccount={prefetchAccount} />
        <div className="md:ml-14 max-md:pb-[calc(6rem+env(safe-area-inset-bottom))]">
          <main id="main-content" className="max-w-6xl mx-auto py-3 md:py-6 px-4 md:px-6">
            {/* Keep streamed route retries from rehydrating the already claimed main element. */}
            <Suspense fallback={null}>{children}</Suspense>
          </main>
        </div>
      </div>
    </LibraryModeProvider>
  )
}
