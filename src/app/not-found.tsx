/**
 * 404 Not Found Page
 *
 * Displayed when a page or resource is not found.
 */

import Link from 'next/link'

export default function NotFound() {
  return (
    <div id="main-content" className="min-h-dvh bg-bg flex items-center justify-center px-4">
      <div className="max-w-md w-full text-center">
        <h1 className="text-6xl font-bold text-gray-300">404</h1>
        <h2 className="mt-4 text-2xl font-bold text-gray-900">Page not found</h2>
        <p className="mt-2 text-gray-600">
          The page you&apos;re looking for doesn&apos;t exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            href="/dashboard"
            className="action action-primary"
          >
            Go to Library
          </Link>
        </div>
      </div>
    </div>
  )
}
