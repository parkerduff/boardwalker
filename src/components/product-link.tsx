'use client'

import { productUrl } from '@/lib/product-url'
import { InlineEditable } from './inline-editable'

export function ProductLink({ url }: { url?: string | null }) {
  const href = productUrl(url)
  if (!href) return null
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onTouchStart={(event) => event.stopPropagation()}
      className="relative inline-flex min-h-11 max-w-full shrink-0 items-center gap-2 rounded-full bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800"
    >
      <span className="shrink-0">View product ↗</span>
      <span className="truncate font-normal">
        {new URL(href).hostname.replace(/^www\./, '')}
      </span>
    </a>
  )
}

export function ProductEditor({
  tileId,
  url,
  onSave,
}: {
  tileId: string
  url?: string | null
  onSave?: (value: string | null) => void
}) {
  return (
    <div className="min-w-0">
      <h3 className="mb-1 text-sm font-medium">Product URL</h3>
      <InlineEditable
        tileId={tileId}
        field="product_url"
        value={url ?? null}
        placeholder="Add product URL…"
        className="text-sm break-all"
        onSave={onSave}
      />
    </div>
  )
}
