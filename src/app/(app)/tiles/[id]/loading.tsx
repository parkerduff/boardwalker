export default function TileLoading() {
  return (
    <div role="status" aria-label="Loading page" className="loading-frame">
      <div className="mb-3 h-11 w-32 bg-stone-100 rounded-full" />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-8">
        <div className="max-md:-mx-4 aspect-[4/3] max-h-[64dvh] bg-stone-200 md:rounded-2xl" />
        <div className="space-y-4">
          <div className="h-11 rounded-xl bg-stone-100" />
          <div className="h-11 rounded-xl bg-stone-100" />
        </div>
      </div>
    </div>
  )
}
