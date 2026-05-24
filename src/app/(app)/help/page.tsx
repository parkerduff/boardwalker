/**
 * Help Page
 *
 * FAQ and documentation for using Boardwalker.
 */

import Link from 'next/link'

export default function HelpPage() {
  return (
    <div className="max-w-4xl">
        <div className="mb-6">
          <Link href="/dashboard" className="text-sm text-gray-500 hover:text-gray-900">
            ← Dashboard
          </Link>
          <h1 className="mt-2 text-2xl font-semibold text-gray-900">
            Help & FAQ
          </h1>
        </div>
        <div className="space-y-8">
          {/* Getting Started */}
          <section className="bg-white rounded-lg shadow p-6">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">Getting Started</h2>
            <div className="prose prose-gray max-w-none">
              <p>
                Boardwalker is a tool for collecting, arranging, and sharing visual material.
                Upload images or save them from URLs, organize them into boards, and share
                your collections with others.
              </p>
            </div>
          </section>

          {/* Creating Tiles */}
          <section className="bg-white rounded-lg shadow p-6">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">Creating Tiles</h2>
            <div className="space-y-3 text-gray-700">
              <p><strong>Upload an image:</strong> Drag and drop an image onto the upload area, or click to browse your files.</p>
              <p><strong>From a URL:</strong> Paste an image URL or webpage URL and we&apos;ll extract the image for you.</p>
              <p><strong>Supported formats:</strong> JPEG, PNG, GIF, and WebP up to 20MB.</p>
            </div>
          </section>

          {/* Organizing Boards */}
          <section className="bg-white rounded-lg shadow p-6">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">Organizing Boards</h2>
            <div className="space-y-3 text-gray-700">
              <p><strong>Create a board:</strong> Click &quot;Create Board&quot; from your dashboard and give it a name.</p>
              <p><strong>Add tiles:</strong> Use the API to add tiles to boards, or create tiles directly on a board.</p>
              <p><strong>Visibility options:</strong></p>
              <ul className="list-disc list-inside ml-4 space-y-1">
                <li><strong>Private:</strong> Only you can see this board</li>
                <li><strong>Public:</strong> Anyone can view this board</li>
                <li><strong>Link Shared:</strong> Only people with the link can view</li>
              </ul>
            </div>
          </section>

          {/* Sharing */}
          <section className="bg-white rounded-lg shadow p-6">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">Sharing Boards</h2>
            <div className="space-y-3 text-gray-700">
              <p><strong>Public boards:</strong> Set visibility to &quot;Public&quot; and share the board URL.</p>
              <p><strong>Link sharing:</strong> Set visibility to &quot;Link Shared&quot;, then create a share link. Anyone with the link can view.</p>
              <p><strong>Revoking access:</strong> You can revoke share links at any time from the board page.</p>
            </div>
          </section>

          {/* Deleted Items */}
          <section className="bg-white rounded-lg shadow p-6">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">Recently Deleted</h2>
            <div className="space-y-3 text-gray-700">
              <p>When you delete a tile or board, it moves to the Trash.</p>
              <p><strong>Restore:</strong> Click &quot;Restore&quot; to bring an item back.</p>
              <p><strong>Permanent deletion:</strong> Items are automatically deleted after 30 days, or you can delete them immediately.</p>
              <p>Access your trash from the dashboard header.</p>
            </div>
          </section>

          {/* Storage */}
          <section className="bg-white rounded-lg shadow p-6">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">Storage Limits</h2>
            <div className="space-y-3 text-gray-700">
              <p>Each account has a storage quota for uploaded images.</p>
              <p><strong>What counts:</strong> The original image, thumbnail, and display versions all count toward your quota.</p>
              <p><strong>Freeing space:</strong> Permanently delete tiles from the Trash to free up storage.</p>
              <p>View your current usage in Settings.</p>
            </div>
          </section>

          {/* API */}
          <section className="bg-white rounded-lg shadow p-6">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">API Access</h2>
            <div className="space-y-3 text-gray-700">
              <p>Access Boardwalker programmatically using API keys.</p>
              <p><strong>Create a key:</strong> Go to Settings and create a new API key.</p>
              <p><strong>Authentication:</strong> Include the key in the <code className="bg-gray-100 px-1 rounded">Authorization: Bearer</code> header.</p>
              <p><strong>Security:</strong> API keys are shown only once. If you lose a key, revoke it and create a new one.</p>
            </div>
          </section>

          {/* Contact */}
          <section className="bg-white rounded-lg shadow p-6">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">Need More Help?</h2>
            <div className="text-gray-700">
              <p>
                If you have questions or run into issues, please reach out via the project repository.
              </p>
            </div>
          </section>
        </div>
    </div>
  )
}
