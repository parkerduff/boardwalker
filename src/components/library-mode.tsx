'use client'

import { createContext, useContext } from 'react'

export const PersonalLibrary = createContext(false)
export function usePersonalLibrary() {
  return useContext(PersonalLibrary)
}
