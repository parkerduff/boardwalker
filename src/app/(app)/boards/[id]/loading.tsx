/**
 * Board Detail Loading State
 *
 * Shows board header + tile grid skeleton while page data loads.
 */

export default function BoardLoading() {
  return (
    <div className="animate-pulse">
      {/* Header skeleton */}
      <div className="flex items-start justify-between mb-6">
        <div className="min-w-0 space-y-2">
          <div className="flex items-center gap-3">
            <div className="h-6 bg-gray-200 rounded w-48" />
            <div className="h-5 bg-gray-100 rounded w-16" />
          </div>
          <div className="h-4 bg-gray-100 rounded w-64" />
        </div>
      </div>

      {/* Tile grid skeleton */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-1.5">
        {Array.from({ length: 12 }).map((_, i) => (
          <div key={i} className="aspect-square bg-gray-200 rounded-lg" />
        ))}
      </div>
    </div>
  )
}
