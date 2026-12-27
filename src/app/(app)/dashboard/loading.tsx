export function BoardsSectionSkeleton() {
  return (
    <div className="motion-safe:animate-pulse" aria-hidden="true">
      <div className="mb-2 h-11 w-32 rounded bg-stone-200" />
      <div className="flex gap-5 overflow-hidden py-1">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="h-12 w-32 shrink-0 rounded-lg bg-stone-200" />
        ))}
      </div>
    </div>
  )
}

export default BoardsSectionSkeleton
