'use client'

import dynamic from 'next/dynamic'

export const CreateTileWizard = dynamic(
  () =>
    import('./create-tile-wizard').then((module) => module.CreateTileWizard),
  {
    loading: () => (
      <div
        role="status"
        className="fixed inset-0 z-50 grid place-items-center bg-white/80"
      >
        Loading…
      </div>
    ),
  }
)
