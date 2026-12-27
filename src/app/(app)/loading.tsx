/**
 * App Loading State
 *
 * Shown while a page in the (app) group is loading.
 * Sidebar persists from layout - this only fills the content area.
 */

export default function AppLoading() {
  return (
    <div role="status" aria-label="Loading page" className="loading-frame">
      <div className="flex items-center justify-between mb-6">
        <div className="h-6 bg-stone-200 rounded w-32" />
      </div>
    </div>
  )
}
