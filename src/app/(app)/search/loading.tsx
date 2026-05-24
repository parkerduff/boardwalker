/**
 * Search Results Loading State
 */

export default function SearchLoading() {
  return (
    <div className="max-w-4xl animate-pulse">
      <div className="mb-6">
        <div className="h-8 bg-gray-200 rounded w-64 mb-2" />
        <div className="h-4 bg-gray-100 rounded w-48" />
      </div>

      <div className="space-y-10">
        {/* Boards section */}
        <section>
          <div className="h-4 bg-gray-200 rounded w-20 mb-3" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="bg-white rounded-lg shadow p-4 space-y-2">
                <div className="h-5 bg-gray-200 rounded w-3/4" />
                <div className="h-4 bg-gray-100 rounded w-full" />
                <div className="h-3 bg-gray-100 rounded w-12" />
              </div>
            ))}
          </div>
        </section>

        {/* Tiles section */}
        <section>
          <div className="h-4 bg-gray-200 rounded w-16 mb-3" />
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="aspect-square bg-gray-200 rounded-lg" />
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
