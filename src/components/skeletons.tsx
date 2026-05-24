/**
 * Skeleton Loader Components
 *
 * Loading placeholders for boards, tiles, and other content.
 */

export function TileSkeleton() {
  return (
    <div className="bg-white rounded-lg shadow overflow-hidden animate-pulse">
      <div className="w-full h-32 bg-gray-200" />
      <div className="p-2">
        <div className="h-4 bg-gray-200 rounded w-3/4" />
      </div>
    </div>
  )
}

export function TileGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <TileSkeleton key={i} />
      ))}
    </div>
  )
}

export function BoardCardSkeleton() {
  return (
    <div className="bg-white rounded-lg shadow p-4 animate-pulse">
      <div className="h-5 bg-gray-200 rounded w-3/4 mb-2" />
      <div className="h-4 bg-gray-200 rounded w-full mb-2" />
      <div className="flex gap-2">
        <div className="h-4 bg-gray-200 rounded w-16" />
        <div className="h-4 bg-gray-200 rounded w-12" />
      </div>
    </div>
  )
}

export function BoardGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <BoardCardSkeleton key={i} />
      ))}
    </div>
  )
}

export function TileDetailSkeleton() {
  return (
    <div className="bg-white rounded-lg shadow overflow-hidden animate-pulse">
      <div className="w-full h-96 bg-gray-200" />
      <div className="p-6 space-y-4">
        <div className="h-8 bg-gray-200 rounded w-1/2" />
        <div className="h-4 bg-gray-200 rounded w-full" />
        <div className="h-4 bg-gray-200 rounded w-3/4" />
        <div className="border-t pt-4 mt-4">
          <div className="h-4 bg-gray-200 rounded w-1/4 mb-2" />
          <div className="h-4 bg-gray-200 rounded w-1/2" />
        </div>
      </div>
    </div>
  )
}

export function PageSkeleton() {
  return (
    <div className="min-h-screen bg-gray-50 animate-pulse">
      {/* Sidebar skeleton */}
      <aside className="fixed left-0 top-0 h-full w-14 bg-white border-r border-gray-200">
        <div className="h-14 flex items-center px-4 border-b border-gray-100">
          <div className="w-6 h-6 rounded bg-gray-200" />
        </div>
        <div className="py-2 space-y-1">
          <div className="mx-1 h-10 bg-gray-100 rounded-md" />
          <div className="mx-1 h-10 bg-gray-50 rounded-md" />
          <div className="mx-1 h-10 bg-gray-50 rounded-md" />
        </div>
      </aside>

      {/* Main content with sidebar offset */}
      <div className="ml-14">
        <main className="max-w-6xl mx-auto py-4 px-6">
          <div className="flex items-center justify-between mb-6">
            <div className="h-6 bg-gray-200 rounded w-48" />
            <div className="h-8 bg-gray-200 rounded w-24" />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="bg-white rounded-lg shadow overflow-hidden">
                <div className="w-full h-32 bg-gray-200" />
              </div>
            ))}
          </div>
        </main>
      </div>
    </div>
  )
}
