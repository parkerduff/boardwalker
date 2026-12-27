import type { BoardTileModel } from './board-service'
import { cachedUrls, signAssets, type SignedUrls } from './signed-urls'

type GalleryTile = Pick<BoardTileModel['tile'],
  'id' | 'title' | 'caption' | 'notes' | 'source_url' | 'product_url' | '_count'> & {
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
export async function galleryTiles(tiles: GalleryTile[], owner: boolean | Promise<boolean>, selected?: string) {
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
  const [ready, isOwner] = await Promise.all([first, owner])

  return {
    isOwner,
    tiles: tiles.map(tile => {
      const asset = tile.cover_media?.asset
      return {
        id: tile.id,
        title: tile.title,
        caption: tile.caption,
        notes: isOwner ? tile.notes : null,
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
