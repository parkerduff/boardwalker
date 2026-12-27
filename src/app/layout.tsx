import type { Metadata } from 'next'
import './globals.css'
import { ToastProvider } from '@/components/toast'

export const metadata: Metadata = {
  title: 'Boardwalker',
  description:
    'A tool for collecting, arranging, and sharing visual material.',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Resolve only display preferences before streamed cards can paint. */}
        <script dangerouslySetInnerHTML={{ __html: `try {
          const root = document.documentElement
          root.toggleAttribute('data-board-masonry', localStorage.getItem('boardwalker:layout') === 'masonry')
          root.toggleAttribute('data-home-grid', localStorage.getItem('boardwalker:home-layout') === 'grid')
          root.toggleAttribute('data-titles', localStorage.getItem('boardwalker:titles') === 'true')
        } catch {}` }} />
      </head>
      <body className="antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-blue-600 focus:text-white focus:rounded-md focus:text-sm focus:font-medium"
        >
          Skip to main content
        </a>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  )
}
