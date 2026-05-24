/**
 * Tile Detail Loading State
 */

export default function TileLoading() {
  return (
    <div className="animate-pulse">
      <div className="mb-4">
        <div className="h-4 bg-gray-100 rounded w-24" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Image area */}
        <div className="lg:col-span-2">
          <div className="aspect-4/3 bg-gray-200 rounded-lg" />
        </div>
        {/* Sidebar */}
        <div className="space-y-4">
          <div className="bg-white rounded-lg shadow p-6 space-y-3">
            <div className="h-6 bg-gray-200 rounded w-3/4" />
            <div className="h-4 bg-gray-100 rounded w-full" />
            <div className="h-4 bg-gray-100 rounded w-2/3" />
          </div>
          <div className="bg-white rounded-lg shadow p-6 space-y-3">
            <div className="h-4 bg-gray-200 rounded w-1/3" />
            <div className="h-4 bg-gray-100 rounded w-full" />
          </div>
        </div>
      </div>
    </div>
  )
}
