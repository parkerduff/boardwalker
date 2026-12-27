import type { Metadata } from 'next'
import './globals.css'
import { GalleryBootstrap } from '@/components/gallery-preferences'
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
      <body className="antialiased">
        <GalleryBootstrap />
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
