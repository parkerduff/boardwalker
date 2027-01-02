import { isPersonal, sharingEnabled } from '@/lib/personal'
/**
 * Help Page
 *
 * FAQ and documentation for using Boardwalker.
 */

import Link from '@/components/pending-link'

export const dynamic = 'force-dynamic'

export default function HelpPage() {
  return (
    <div className="max-w-4xl">
        <div className="mb-6">
          <Link href="/dashboard" className="action action-secondary">
            ← Library
          </Link>
          <h1 className="mt-2 text-2xl font-semibold text-gray-900">
            Help & FAQ
          </h1>
        </div>
        <div className="space-y-8">
          {/* Getting Started */}
          <section className="content-card">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">Getting Started</h2>
            <div className="prose prose-gray max-w-none">
              <p>
                Create a board, then upload images to organize your library.
              </p>
            </div>
          </section>

          {/* Creating Tiles */}
          <section className="content-card">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">Creating Tiles</h2>
            <div className="space-y-3 text-gray-700">
              <p><strong>Upload an image:</strong> On your phone, tap + to pick a photo. On desktop, choose Add → New tile in Library, then drop an image or browse your files.</p>
              <p><strong>Save from a link:</strong> On desktop, choose Add and paste the link. On your phone, open the … menu in Library or on a board and choose Save from link. X and Instagram posts save all of their photos as one tile. Other pages save their main image.</p>
              <p><strong>Source link:</strong> Use the optional Link field to save the original URL with your image.</p>
              <p><strong>Supported formats:</strong> JPEG, PNG, GIF, and WebP up to 50 MiB. Boardwalker compresses large still images to 10 MiB or less before saving.</p>
            </div>
          </section>

          {/* Organizing Boards */}
          <section className="content-card">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">Organizing Boards</h2>
            <div className="space-y-3 text-gray-700">
              <p><strong>Create a board:</strong> In Library, open the … menu on your phone or Add on desktop, then choose New board.</p>
              <p><strong>Add tiles:</strong> Open a board and choose Add, or use Add to board from a tile’s menu.</p>
              {sharingEnabled && (
                <ul className="list-disc list-inside ml-4 space-y-1">
                  <li><strong>Private:</strong> You and people you invite can see this board</li>
                  <li><strong>Public:</strong> {isPersonal ? 'Everyone who can open this Boardwalker' : 'Anyone'} can view this board</li>
                  <li><strong>Link only:</strong> Only people with the link can view{isPersonal && '. They must also be able to open this Boardwalker'}</li>
                </ul>
              )}
            </div>
          </section>

          {/* Sharing */}
          {sharingEnabled && (
            <section className="content-card">
              <h2 className="text-xl font-semibold text-gray-900 mb-4">Sharing Boards</h2>
              <div className="space-y-3 text-gray-700">
                <p><strong>Public boards:</strong> Set visibility to &quot;Public&quot; and share the board URL.</p>
                <p>For a private board, choose Share and pick who to invite. They find the board under Shared with me.</p>
                <p>Invited people can look. Choose Can add to let someone add tiles, on any kind of board. They can edit and take back only their own tiles. You can remove any tile from your board.</p>
                <p>For Link only, create a link in Share. Anyone with that link can view the board. Revoke each link separately or switch to Private to revoke them all. People you invited can open it again when you return to Private.</p>
                <p>Public tiles have their own public URL. Turning this off restores board access rules. A tile on any public board remains public.</p>
              </div>
            </section>
          )}
          {/* Deleted Items */}
          <section className="content-card">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">Recently Deleted</h2>
            <div className="space-y-3 text-gray-700">
              <p>When you delete a tile or board, it moves to the Trash.</p>
              <p><strong>Restore:</strong> Click &quot;Restore&quot; to bring an item back.</p>
              <p><strong>Permanent deletion:</strong> {isPersonal ? 'Choose Delete Forever to remove items from this library.' : 'Items are automatically deleted after 30 days, or you can delete them immediately.'}</p>
              <p>Open Trash from the … menu in Library on your phone or from the sidebar on desktop.</p>
            </div>
          </section>

          {/* Storage */}
          <section className="content-card">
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
            <section className="content-card">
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
          <section className="content-card">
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
