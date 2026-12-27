export function BoardsSectionSkeleton() {
  return (
    <div className="animate-pulse">
      <div className="mb-6 h-9 w-40 rounded bg-stone-200" />
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-6">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i}>
            <div className="aspect-[3/2] rounded-xl bg-stone-200" />
            <div className="mt-3 h-5 w-1/2 rounded bg-stone-200" />
          </div>
        ))}
      </div>
    </div>
  )
}

export default BoardsSectionSkeleton
