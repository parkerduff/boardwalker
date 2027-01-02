import { personName } from '@/lib/person-name'
import type { BoardTileModel } from './board-service'
import { cachedUrls, signAssets, type SignedUrls } from './signed-urls'

type GalleryTile = Pick<BoardTileModel['tile'],
  'id' | 'owner' | 'title' | 'caption' | 'notes' | 'source_url' | 'product_url' | '_count'> & {
  owner_id?: string
  cover_media?: {
    asset: Omit<NonNullable<BoardTileModel['tile']['cover_media']>['asset'], 'bytes_display'>
  } | null
}

function imageUrls(urls?: SignedUrls) {
  return {
    thumbnailUrl: urls?.thumbnail ?? null,
    displayUrl: urls?.display ?? urls?.original ?? null,
  }
}

// Call only after board/token access checks. Ownership gates notes, not public covers.
// On a board, pass the viewer too: a shared board holds other people's tiles.
export async function galleryTiles(
  tiles: GalleryTile[],
  owner: boolean | Promise<boolean>,
  selected?: string,
  viewer?: string | null | Promise<string | null | undefined>
) {
  const priority = new Set<string>()
  const assets = new Map<string, NonNullable<GalleryTile['cover_media']>['asset']>()
  tiles.forEach((tile, index) => {
    const asset = tile.cover_media?.asset
    if (!asset) return
    assets.set(asset.id, asset)
    if (index < 8 || tile.id === selected || cachedUrls(asset)) priority.add(asset.id)
  })

  const covers = [...assets.values()]
  const first = signAssets(covers.filter(asset => priority.has(asset.id)))
  const rest = signAssets(covers.filter(asset => !priority.has(asset.id)))
  const [ready, isOwner, viewerId] = await Promise.all([first, owner, viewer])

  return {
    isOwner,
    tiles: tiles.map(tile => {
      const asset = tile.cover_media?.asset
      const mine = viewer === undefined ? isOwner : !!viewerId && tile.owner_id === viewerId
      return {
        mine,
        addedBy: mine ? null : personName(tile.owner),
        id: tile.id,
        title: tile.title,
        caption: tile.caption,
        notes: mine ? tile.notes : null,
        sourceUrl: tile.source_url,
        productUrl: tile.product_url ?? null,
        mediaCount: tile._count?.media ?? 1,
        image_width: asset?.width ?? 1,
        image_height: asset?.height ?? 1,
        ...imageUrls(asset && ready.get(asset.id)),
        pending: asset && !priority.has(asset.id)
          ? rest.then(urls => imageUrls(urls.get(asset.id)))
          : undefined,
      }
    }),
  }
}
