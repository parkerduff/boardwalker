import { type NextRequest } from 'next/server'
import { getStorageAdapter } from '@/lib/adapters'
import { isLibraryImage } from '@/lib/adapters/storage-local'
import { isPersonal } from '@/lib/personal'

export async function GET(request: NextRequest) {
  const path = request.nextUrl.searchParams.get('image')
  if (!isPersonal || !path || !isLibraryImage(path)) return new Response(null, { status: 404 })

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
