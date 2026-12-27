export default function TrashLoading() {
  return (
    <div role="status" aria-label="Loading trash" className="loading-frame">
      <div className="h-7 w-40 rounded bg-stone-200" />
      <div className="mt-1 mb-6 h-5 max-w-80 rounded bg-stone-100" />
      <div className="mb-4 h-7 w-32 rounded bg-stone-200" />
      {[0, 1, 2].map(i => <div key={i} className="h-[76px] border-b border-stone-100 bg-white" />)}
    </div>
  )
}
