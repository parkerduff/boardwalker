/**
 * Dashboard Loading State
 *
 * Shows boards grid + recent tiles skeleton while data loads.
 */

export default function DashboardLoading() {
  return (
    <div className="animate-pulse">
      {/* Boards section */}
      <section className="mb-10">
        <div className="flex items-center justify-between mb-4">
          <div className="h-6 bg-gray-200 rounded w-32" />
          <div className="h-9 bg-gray-200 rounded w-20" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="bg-white rounded-lg shadow p-4 space-y-3">
              <div className="h-5 bg-gray-200 rounded w-3/4" />
              <div className="h-4 bg-gray-100 rounded w-full" />
              <div className="grid grid-cols-2 gap-1">
                {Array.from({ length: 4 }).map((_, j) => (
                  <div key={j} className="aspect-square bg-gray-100 rounded" />
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Recent tiles section */}
      <section>
        <div className="flex items-center justify-between mb-5">
          <div className="h-5 bg-gray-200 rounded w-28" />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="aspect-square bg-gray-200 rounded-lg" />
          ))}
        </div>
      </section>
    </div>
  )
}
