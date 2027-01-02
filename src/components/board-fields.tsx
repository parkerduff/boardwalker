'use client'

import { usePersonalLibrary, useSharing } from './library-mode'

type Visibility = 'private' | 'public' | 'link_shared'

interface BoardFieldsProps {
  name?: string
  setName?: (name: string) => void
  description?: string
  setDescription?: (description: string) => void
  visibility?: Visibility
  setVisibility?: (visibility: Visibility) => void
}

export function BoardFields({
  name, setName, description, setDescription, visibility, setVisibility,
}: BoardFieldsProps) {
  const personal = usePersonalLibrary()
  const sharing = useSharing()
  return (
    <>
      <div className="rounded-2xl bg-stone-100 divide-y divide-stone-200">
        <label className="block px-4 py-3 text-xs font-medium text-stone-600">
          Name
          <input
            maxLength={100}
            required
            id="name"
            name="name"
            value={name}
            onChange={(e) => setName?.(e.target.value)}
            className="block w-full bg-transparent focus-visible:ring-2 focus-visible:ring-stone-500 rounded pt-1 text-base font-normal text-stone-950"
          />
        </label>
        <label className="block px-4 py-3 text-xs font-medium text-stone-600">
          Description
          <textarea
            id="description"
            name="description"
            value={description}
            onChange={(e) => setDescription?.(e.target.value)}
            placeholder="Optional"
            maxLength={2000}
            rows={2}
            className="block w-full bg-transparent focus-visible:ring-2 focus-visible:ring-stone-500 rounded resize-none pt-1 text-base font-normal text-stone-950"
          />
        </label>
      </div>
      {sharing && (
        <>
        <label className="mt-3 flex items-center justify-between gap-2 rounded-2xl bg-stone-100 pl-4 pr-3 text-sm font-medium text-stone-700">
          Visibility
          <select
            name="visibility"
            value={visibility}
            onChange={(e) => setVisibility?.(e.target.value as Visibility)}
            className="min-w-0 h-12 flex-1 text-right bg-transparent rounded text-stone-950"
          >
            <option value="private">Private</option>
            <option value="public">Public</option>
            <option value="link_shared">Link only</option>
          </select>
        </label>
        {personal && (
          <p className="mt-2 px-4 text-xs text-stone-600">
            Private is only you and people you invite. Public is everyone who can open this Boardwalker. Link only is anyone among them with the link.
          </p>
        )}
        </>
      )}
    </>
  )
}
