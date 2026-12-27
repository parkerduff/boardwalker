import type { MediaAsset } from '@prisma/client'

export type CoverRow = Pick<
  MediaAsset,
  | 'width'
  | 'height'
  | 'bytes_display'
  | 'image_sizes'
  | 'signed_urls'
  | 'signed_urls_expire_at'
> & { asset_id: string | null }

export function coverFromRow(row: CoverRow) {
  if (!row.asset_id) return null
  return {
    asset: {
      id: row.asset_id,
      width: row.width,
      height: row.height,
      bytes_display: row.bytes_display,
      image_sizes: row.image_sizes,
      signed_urls: row.signed_urls,
      signed_urls_expire_at: row.signed_urls_expire_at,
    },
  }
}
