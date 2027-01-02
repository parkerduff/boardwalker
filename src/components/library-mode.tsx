'use client'

import { createContext, useContext } from 'react'

const LibraryMode = createContext({ personal: false, sharing: true })
export function LibraryModeProvider({ personal, sharing, children }: {
  personal: boolean
  sharing: boolean
  children: React.ReactNode
}) {
  return <LibraryMode.Provider value={{ personal, sharing }}>{children}</LibraryMode.Provider>
}

export function usePersonalLibrary() {
  return useContext(LibraryMode).personal
}

/** False only when this library has a single user and nobody to share with. */
export function useSharing() {
  return useContext(LibraryMode).sharing
}
