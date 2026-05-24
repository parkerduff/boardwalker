/**
 * Cleanup orphaned tiles - tiles without a cover_media_id cannot be displayed.
 *
 * Run with:
 *   SEED_ALLOW_REMOTE=1 npx tsx prisma/cleanup-orphaned-tiles.ts
 *
 * Use --dry-run to preview what would be deleted without making changes:
 *   SEED_ALLOW_REMOTE=1 npx tsx prisma/cleanup-orphaned-tiles.ts --dry-run
 */

import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()
const isDryRun = process.argv.includes('--dry-run')

function validateDatabaseHost(): void {
  if (process.env.SEED_ALLOW_REMOTE === '1') {
    console.warn(
      'Safety guard bypassed via SEED_ALLOW_REMOTE=1. ' +
        'Make sure you know what you are doing.'
    )
    return
  }

  const dbUrl = process.env.DATABASE_URL || ''
  const allowedHosts = ['localhost', '127.0.0.1', 'host.docker.internal', 'db', 'postgres']
  try {
    const url = new URL(dbUrl)
    const host = url.hostname.toLowerCase()
    const isAllowed = allowedHosts.some(
      (allowed) => host === allowed || host.endsWith(`.${allowed}`)
    )
    if (!isAllowed) {
      throw new Error(
        `Cleanup script refused: DATABASE_URL host "${host}" is not a local/Docker host. ` +
          `Set SEED_ALLOW_REMOTE=1 to bypass.`
      )
    }
  } catch (e) {
    if (e instanceof Error && e.message.includes('Cleanup script refused')) {
      throw e
    }
    throw new Error(`Cleanup script refused: Invalid DATABASE_URL format`)
  }
}

async function main() {
  validateDatabaseHost()

  console.log(isDryRun ? '=== DRY RUN MODE ===' : '=== CLEANUP MODE ===')
  console.log('')

  // 1. Find tiles with no cover_media_id
  const tilesNoCoverId = await prisma.tile.findMany({
    where: { cover_media_id: null, deleted_at: null },
    select: {
      id: true,
      title: true,
      owner_id: true,
      _count: { select: { board_tiles: true, media: true } },
    },
  })
  console.log(`Found ${tilesNoCoverId.length} tiles without cover_media_id`)

  // 2. Find tiles where cover_media_id points to missing TileMedia
  const tilesWithCover = await prisma.tile.findMany({
    where: { cover_media_id: { not: null }, deleted_at: null },
    select: {
      id: true,
      title: true,
      cover_media_id: true,
      cover_media: { select: { id: true, asset: { select: { id: true } } } },
      _count: { select: { board_tiles: true } },
    },
  })
  const tilesMissingCoverMedia = tilesWithCover.filter((t) => !t.cover_media)
  console.log(`Found ${tilesMissingCoverMedia.length} tiles with cover_media_id pointing to missing TileMedia`)

  // 3. Find tiles where cover_media exists but asset is missing
  const tilesMissingAsset = tilesWithCover.filter((t) => t.cover_media && !t.cover_media.asset)
  console.log(`Found ${tilesMissingAsset.length} tiles with cover_media but missing asset`)

  // 4. Find assets with placeholder paths (seed data without actual storage files)
  const placeholderAssets = await prisma.mediaAsset.findMany({
    where: {
      image_sizes: { path: ['thumbnail'], string_contains: 'placeholder' },
    },
    select: { id: true },
  })
  console.log(`Found ${placeholderAssets.length} assets with placeholder storage paths`)

  // Find tiles using placeholder assets
  const placeholderAssetIds = placeholderAssets.map((a) => a.id)
  const tilesWithPlaceholderAssets = placeholderAssetIds.length > 0
    ? await prisma.tile.findMany({
        where: {
          deleted_at: null,
          cover_media: { asset_id: { in: placeholderAssetIds } },
        },
        select: {
          id: true,
          title: true,
          _count: { select: { board_tiles: true } },
        },
      })
    : []
  console.log(`Found ${tilesWithPlaceholderAssets.length} tiles using placeholder assets`)

  // Combine all orphaned tiles
  const orphanedTiles = [
    ...tilesNoCoverId,
    ...tilesMissingCoverMedia,
    ...tilesMissingAsset,
    ...tilesWithPlaceholderAssets,
  ].filter((t, i, arr) => arr.findIndex((x) => x.id === t.id) === i)

  console.log(``)
  console.log(`Total orphaned tiles: ${orphanedTiles.length}`)

  if (orphanedTiles.length === 0) {
    console.log('Nothing to clean up!')
    return
  }

  // Show what we found
  for (const tile of orphanedTiles) {
    console.log(
      `  - Tile ${tile.id} (title: ${tile.title || '<none>'}, ` +
        `boards: ${tile._count.board_tiles})`
    )
  }

  if (isDryRun) {
    console.log('')
    console.log('Dry run complete. Run without --dry-run to delete these tiles.')
    return
  }

  console.log('')
  console.log('Deleting orphaned tiles and related data...')

  const tileIds = orphanedTiles.map((t) => t.id)

  // Delete in order respecting foreign keys
  const deletedBoardTiles = await prisma.boardTile.deleteMany({
    where: { tile_id: { in: tileIds } },
  })
  console.log(`  Deleted ${deletedBoardTiles.count} board_tile associations`)

  const deletedBookmarks = await prisma.tileBookmark.deleteMany({
    where: { tile_id: { in: tileIds } },
  })
  console.log(`  Deleted ${deletedBookmarks.count} tile bookmarks`)

  const deletedTileMedia = await prisma.tileMedia.deleteMany({
    where: { tile_id: { in: tileIds } },
  })
  console.log(`  Deleted ${deletedTileMedia.count} tile_media records`)

  const deletedTiles = await prisma.tile.deleteMany({
    where: { id: { in: tileIds } },
  })
  console.log(`  Deleted ${deletedTiles.count} tiles`)

  // Clean up orphaned assets (placeholder assets no longer referenced)
  if (placeholderAssetIds.length > 0) {
    // First delete any remaining TileMedia referencing these assets
    const deletedOrphanedMedia = await prisma.tileMedia.deleteMany({
      where: { asset_id: { in: placeholderAssetIds } },
    })
    console.log(`  Deleted ${deletedOrphanedMedia.count} orphaned tile_media records`)

    const deletedAssets = await prisma.mediaAsset.deleteMany({
      where: { id: { in: placeholderAssetIds } },
    })
    console.log(`  Deleted ${deletedAssets.count} placeholder assets`)
  }

  console.log('')
  console.log('Cleanup complete!')
}

main()
  .catch((e) => {
    console.error('Cleanup failed:', e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
