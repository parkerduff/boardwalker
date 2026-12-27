'use client'

import { createContext, useContext, useEffect, useState } from 'react'

const Preferences = createContext({ titles: false, toggle: () => {} })
const key = 'boardwalker:titles'

export function GalleryPreferences({ children }: { children: React.ReactNode }) {
  const [titles, setTitles] = useState(false)
  useEffect(() => {
    try {
      setTitles(localStorage.getItem(key) === 'true')
    } catch {
      // Browser storage is optional.
    }
  }, [])

  function toggle() {
    document.documentElement.toggleAttribute('data-titles', !titles)
    setTitles(!titles)
    try {
      localStorage.setItem(key, String(!titles))
    } catch {
      // Keep the preference in memory for this session.
    }
  }

  return <Preferences.Provider value={{ titles, toggle }}>{children}</Preferences.Provider>
}

export function useGalleryTitles() {
  return useContext(Preferences)
}

export function TitlePreference({ onSelect }: { onSelect: () => void }) {
  const { titles, toggle } = useGalleryTitles()
  return (
    <button
      type="button"
      className="flex items-center text-sm text-gray-700 w-full hover:bg-gray-100"
      onClick={() => { toggle(); onSelect() }}
    >
      <span aria-hidden="true" className="text-base">Aa</span>
      {titles ? 'Hide titles' : 'Show titles'}
    </button>
  )
}
