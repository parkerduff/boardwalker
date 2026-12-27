'use client'

export function TitlePreference({ onSelect }: { onSelect: () => void }) {
  function toggle() {
    const titles = document.documentElement.toggleAttribute('data-titles')
    try {
      localStorage.setItem('boardwalker:titles', String(titles))
    } catch {
      // The document preference still works without storage.
    }
    onSelect()
  }

  return (
    <button
      type="button"
      className="flex items-center text-sm text-gray-700 w-full hover:bg-gray-100"
      onClick={toggle}
    >
      <span aria-hidden="true" className="text-base">Aa</span>
      <span className="gallery-title">Hide titles</span>
      <span className="show-titles">Show titles</span>
    </button>
  )
}
