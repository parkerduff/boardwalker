/**
 * App Shell Component
 *
 * Provides consistent layout for authenticated pages with sidebar navigation.
 */

import { Sidebar } from './sidebar'

interface AppShellProps {
  children: React.ReactNode
}

export function AppShell({ children }: AppShellProps) {
  return (
    <div className="min-h-screen bg-gray-50">
      <Sidebar />
      
      {/* Main content with sidebar offset */}
      <div className="ml-14">
        <main id="main-content" className="max-w-6xl mx-auto py-4 px-6">
          {children}
        </main>
      </div>
    </div>
  )
}
