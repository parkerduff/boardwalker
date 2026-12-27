import { isPersonal } from '@/lib/personal'
/**
 * App Layout
 *
 * Persistent shell for authenticated app routes.
 * Sidebar, header, and search bar stay rendered across navigation.
 */

import { PersonalLibraryProvider } from '@/components/library-mode'
import { GalleryPreferences } from '@/components/gallery-preferences'
import { Sidebar } from '@/components/sidebar'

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
          <main id="main-content" className="max-w-6xl mx-auto py-3 md:py-6 px-4 md:px-6">
            <GalleryPreferences>{children}</GalleryPreferences>
          </main>
        </div>
      </div>
    </PersonalLibraryProvider>
  )
}
