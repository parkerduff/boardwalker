import { isPersonal } from '@/lib/personal'
/**
 * App Layout
 *
 * Persistent shell for authenticated app routes.
 * Sidebar, header, and search bar stay rendered across navigation.
 */

import { Suspense } from 'react'
import { PersonalLibraryProvider } from '@/components/library-mode'
import { Sidebar } from '@/components/sidebar'
import { GlobalSearch } from '@/components/global-search'

export default function AppLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <PersonalLibraryProvider value={isPersonal}>
      <div className="min-h-screen bg-bg">
        <Sidebar />
        <div className="md:ml-14 max-md:pb-[calc(6rem+env(safe-area-inset-bottom))]">
          {/* Header with centered global search */}
          <header className="hidden has-[[data-search-page]]:block md:block sticky top-0 z-20 bg-bg/85 backdrop-blur-xl md:border-b border-gray-200">
            <div className="max-w-6xl mx-auto px-4 md:px-6 h-14 flex items-center justify-center">
              <Suspense fallback={<div className="w-full max-w-xl h-10 bg-gray-100 rounded-full animate-pulse" />}>
                <GlobalSearch />
              </Suspense>
            </div>
          </header>
          <main id="main-content" className="max-w-6xl mx-auto py-4 md:py-8 px-4 md:px-6">
            {children}
          </main>
        </div>
      </div>
    </PersonalLibraryProvider>
  )
}
