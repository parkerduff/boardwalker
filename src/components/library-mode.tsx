'use client'

import { createContext, useContext } from 'react'

const PersonalLibrary = createContext(false)
export function PersonalLibraryProvider({ value, children }: { value: boolean; children: React.ReactNode }) {
  return <PersonalLibrary.Provider value={value}>{children}</PersonalLibrary.Provider>
}

export function usePersonalLibrary() {
  return useContext(PersonalLibrary)
}
