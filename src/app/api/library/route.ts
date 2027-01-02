import { type NextRequest } from 'next/server'
import { getStorageAdapter } from '@/lib/adapters'
import { isLibraryImage } from '@/lib/adapters/storage-local'
import { getOptionalSessionUser } from '@/lib/auth'
import { boardsOpenTo } from '@/lib/auth/board-access'
import { db } from '@/lib/db/client'
import { isPersonal } from '@/lib/personal'

// A photo is visible to its owner and to anyone who can open a tile showing it.
// Link-only boards cannot send their link with each photo, so this accepts anyone
// who knows the photo's random address, for as long as the board has a live link.
async function canSee(path: string, userId: string) {
  const asset = await db.mediaAsset.findFirst({
    where: {
      id: path.split('/')[1],
      OR: [
        { owner_id: userId },
        { tile_media: { some: { tile: {
          deleted_at: null,
          OR: [
            { visibility: 'public' },
            { board_tiles: { some: { board: { OR: [
              boardsOpenTo(userId),
              { visibility: 'link_shared', deleted_at: null, share_links: { some: { revoked_at: null } } },
            ] } } } },
          ],
        } } } },
      ],
    },
    select: { image_sizes: true },
  })
  return !!asset && Object.values(asset.image_sizes as Record<string, string>).includes(path)
}

export async function GET(request: NextRequest) {
  const path = request.nextUrl.searchParams.get('image')
  if (!isPersonal || !path || !isLibraryImage(path)) return new Response(null, { status: 404 })
  const user = await getOptionalSessionUser()
  if (!user || !await canSee(path, user.id)) return new Response(null, { status: 404 })

  try {
    const image = await getStorageAdapter().download('tiles', path)
    const format = path.split('.').pop()
    return new Response(new Uint8Array(image), {
      headers: {
        'Content-Type': 'image/' + (format === 'jpg' ? 'jpeg' : format),
        'Cache-Control': 'private, max-age=3600',
        'Cross-Origin-Resource-Policy': 'same-origin',
      },
    })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new Response(null, { status: 404 })
    throw error
  }
}
