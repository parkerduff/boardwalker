'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'

export default function PageError({ error, reset }: { error: Error; reset: () => void }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  return (
    <div className="py-12 text-center">
      <p role="alert">This page couldn’t load.</p>
      <button
        disabled={pending}
        className="mt-4 rounded-md bg-teal-700 px-4 py-2 text-white disabled:opacity-60"
        onClick={() => {
          // A router refresh reuses the rejected module promise.
          if (error.name === 'ChunkLoadError' || document.getElementById('gallery-reload')) {
            window.location.reload()
            return
          }
          startTransition(() => {
            router.refresh()
            reset()
          })
        }}
      >
        Try again
      </button>
    </div>
  )
}
