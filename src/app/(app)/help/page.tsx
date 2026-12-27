import { isPersonal } from '@/lib/personal'
/**
 * Help Page
 *
 * FAQ and documentation for using Boardwalker.
 */

import Link from 'next/link'

export const dynamic = 'force-dynamic'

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
                Upload images or save them from URLs, then organize them into boards.
              </p>
            </div>
          </section>

          {/* Creating Tiles */}
          <section className="bg-white rounded-lg shadow p-6">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">Creating Tiles</h2>
            <div className="space-y-3 text-gray-700">
              <p><strong>Upload an image:</strong> Drag and drop an image onto the upload area, or click to browse your files.</p>
              <p><strong>From a URL:</strong> Paste an image URL or webpage URL and we&apos;ll extract the image for you.</p>
              <p><strong>Supported formats:</strong> JPEG, PNG, GIF, and WebP up to 50 MiB. Boardwalker compresses large still images to 10 MiB or less before saving.</p>
            </div>
          </section>

          {/* Organizing Boards */}
          <section className="bg-white rounded-lg shadow p-6">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">Organizing Boards</h2>
            <div className="space-y-3 text-gray-700">
              <p><strong>Create a board:</strong> Choose Add → New board from your dashboard and give it a name.</p>
              <p><strong>Add tiles:</strong> Open a board and choose Add, or use Add to board from a tile’s menu.</p>
              {!isPersonal && (
                <ul className="list-disc list-inside ml-4 space-y-1">
                  <li><strong>Private:</strong> You and invited viewers can see this board</li>
                  <li><strong>Public:</strong> Anyone can view this board</li>
                  <li><strong>Link only:</strong> Only people with the link can view</li>
                </ul>
              )}
            </div>
          </section>

          {/* Sharing */}
          {!isPersonal && (
            <section className="bg-white rounded-lg shadow p-6">
              <h2 className="text-xl font-semibold text-gray-900 mb-4">Sharing Boards</h2>
              <div className="space-y-3 text-gray-700">
                <p><strong>Public boards:</strong> Set visibility to &quot;Public&quot; and share the board URL.</p>
                <p>For a private board, choose Share and enter an existing user’s email or username. They can find the board under Shared with me and view it after signing in.</p>
                <p>For Link only, create a link in Share. Anyone with that link can view the board. Revoke each link separately or switch to Private to revoke them all. Saved viewers regain access when you return to Private.</p>
                <p>Public tiles have their own public URL. Turning this off restores board access rules. A tile on any public board remains public.</p>
              </div>
            </section>
          )}
          {/* Deleted Items */}
          <section className="bg-white rounded-lg shadow p-6">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">Recently Deleted</h2>
            <div className="space-y-3 text-gray-700">
              <p>When you delete a tile or board, it moves to the Trash.</p>
              <p><strong>Restore:</strong> Click &quot;Restore&quot; to bring an item back.</p>
              <p><strong>Permanent deletion:</strong> {isPersonal ? 'Choose Delete Forever to remove items from this library.' : 'Items are automatically deleted after 30 days, or you can delete them immediately.'}</p>
              <p>Open Trash from the sidebar.</p>
            </div>
          </section>

          {/* Storage */}
          <section className="bg-white rounded-lg shadow p-6">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">Storage Limits</h2>
            <div className="space-y-3 text-gray-700">
              <p>{isPersonal ? 'This library stores uploaded images on this computer.' : 'Each account has a storage quota for uploaded images.'}</p>
              <p><strong>What counts:</strong> The original image, thumbnail, and display versions all count toward your quota.</p>
              <p><strong>Freeing space:</strong> Permanently delete tiles from the Trash to free up storage.</p>
              <p>View your current usage in Settings.</p>
            </div>
          </section>

          {/* API */}
          {!isPersonal && (
            <section className="bg-white rounded-lg shadow p-6">
              <h2 className="text-xl font-semibold text-gray-900 mb-4">API Access</h2>
              <div className="space-y-3 text-gray-700">
                <p>Access Boardwalker programmatically using API keys.</p>
                <p><strong>Create a key:</strong> Go to Settings and create a new API key.</p>
                <p><strong>Authentication:</strong> Include the key in the <code className="bg-gray-100 px-1 rounded">Authorization: Bearer</code> header.</p>
                <p><strong>Security:</strong> API keys are shown only once. If you lose a key, revoke it and create a new one.</p>
              </div>
            </section>
          )}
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
