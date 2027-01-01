import { productUrl } from '@/lib/product-url'
/**
 * Tile API Routes
 *
 * POST /api/tiles - Create tile(s) from URL or file upload
 * GET /api/tiles - List user's tiles
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import {
  createTileFromUrl,
  createTileFromUpload,
  MAX_MULTI_IMAGES,
  listUserTiles,
  TileServiceError,
} from '@/lib/services/tile-service'
import { toTileDetailDtoList } from '@/lib/dto/tile-serializers'
import { badRequest, conflict, internalError, payloadTooLarge, handleAuthError } from '@/lib/api/errors'
import { MAX_FILE_SIZE, MAX_REQUEST_SIZE } from '@/lib/ingest/image-limits'
import { validateImage, ValidationError } from '@/lib/ingest/upload-validation'

export async function POST(request: NextRequest) {
  let user
  try {
    const auth = await requireAuth(request, { scope: 'tiles:write' })
    user = auth.user
  } catch (error) {
    return handleAuthError(error)
  }

  const contentType = request.headers.get('content-type') || ''

  const saveKey = request.headers.get('Idempotency-Key')
  if (saveKey !== null && !/^[a-zA-Z0-9_-]{1,64}$/.test(saveKey)) {
    return badRequest('Invalid Idempotency-Key')
  }

  if (contentType.includes('multipart/form-data')) {
    // Reject oversized requests before buffering the body.
    const contentLength = parseInt(request.headers.get('content-length') ?? '', 10)
    if (!isNaN(contentLength) && contentLength > MAX_REQUEST_SIZE) {
      return payloadTooLarge('Multipart request exceeds 51 MiB')
    }

    let formData: FormData
    try {
      formData = await request.formData()
    } catch {
      return badRequest('Invalid multipart form data')
    }

    const file = formData.get('file')
    if (!file || !(file instanceof File)) {
      return badRequest('file field is required for multipart uploads')
    }

    if (file.size > MAX_FILE_SIZE) {
      return payloadTooLarge(`File size exceeds maximum of ${MAX_FILE_SIZE / (1024 * 1024)}MB`)
    }

    const boardId = formData.get('board_id')
    const title = formData.get('title')
    const caption = formData.get('caption')
    const sourceUrl = formData.get('source_url')
    const link = productUrl(formData.get('product_url'))
    if (link === undefined) return badRequest('Enter a valid HTTP or HTTPS product URL')
    const clientHash = formData.get('image_hash')

    const buffer = Buffer.from(await file.arrayBuffer())

    try {
      await validateImage(buffer, file.type)
    } catch (error) {
      if (error instanceof ValidationError) {
        return badRequest(error.message, [{ code: error.code, message: error.message }])
      }
      throw error
    }

    try {
      const tile = await createTileFromUpload({
        userId: user.id,
        uploadKey: saveKey ?? undefined,
        buffer,
        filename: file.name,
        contentType: file.type,
        boardId: typeof boardId === 'string' ? boardId : undefined,
        title: typeof title === 'string' ? title.trim() : undefined,
        caption: typeof caption === 'string' ? caption.trim() : undefined,
        productUrl: link ?? undefined,
        sourceUrl: typeof sourceUrl === 'string' ? sourceUrl.trim() : undefined,
        imageHash: typeof clientHash === 'string' && clientHash.match(/^[a-f0-9]{64}$/) ? clientHash : undefined,
      })

      const dtos = await toTileDetailDtoList([tile], true)
      if (dtos.length === 0) {
        console.error('Tile upload: serialization dropped tile', { tileId: tile.id })
        return internalError('Failed to serialize uploaded tile')
      }
      return NextResponse.json({ data: dtos }, { status: 201 })
    } catch (error) {
      if (error instanceof TileServiceError) {
        if (error.code === 'UPLOAD_DELETED') return conflict(error.message)
        if (error.statusCode === 413) {
          return payloadTooLarge(error.message)
        }
        return badRequest(error.message, [{ code: error.code, message: error.message }])
      }
      console.error('Tile upload error:', error)
      return internalError()
    }
  }

  if (contentType.includes('application/json')) {
    let body: unknown
    try {
      body = await request.json()
    } catch {
      return badRequest('Invalid JSON body')
    }

    if (!body || typeof body !== 'object') {
      return badRequest('Request body must be an object')
    }

    const link = productUrl('product_url' in body ? body.product_url : null)
    if (link === undefined) return badRequest('Enter a valid HTTP or HTTPS product URL')
    const { url, caption, image_urls, selected_image_url, board_id, board_hint, multi } = body as {
      url?: unknown
      caption?: unknown
      image_urls?: unknown
      selected_image_url?: unknown
      board_id?: unknown
      board_hint?: unknown
      multi?: unknown
    }

    if (typeof url !== 'string' || !url.trim()) {
      return badRequest('url is required and must be a non-empty string')
    }

    if (board_id !== undefined && board_hint !== undefined) {
      return badRequest('board_id and board_hint are mutually exclusive')
    }

    if (selected_image_url !== undefined && multi === true) {
      return badRequest('selected_image_url cannot be used with multi=true')
    }

    if (caption !== undefined && typeof caption !== 'string') {
      return badRequest('caption must be a string')
    }

    if (image_urls !== undefined) {
      if (selected_image_url !== undefined || multi !== undefined) {
        return badRequest('image_urls cannot be used with selected_image_url or multi')
      }
      if (!Array.isArray(image_urls) || !image_urls.every((src) => typeof src === 'string')) {
        return badRequest('image_urls must be a list of image links')
      }
      if (image_urls.length === 0) return badRequest('No photos were found on the page')
      if (image_urls.length > MAX_MULTI_IMAGES) {
        return badRequest(`image_urls can list up to ${MAX_MULTI_IMAGES} photos`)
      }
    }

    try {
      const result = await createTileFromUrl({
        userId: user.id,
        url: url.trim(),
        saveKey: saveKey ?? undefined,
        caption: caption?.trim() || undefined,
        imageUrls: image_urls as string[] | undefined,
        productUrl: link ?? undefined,
        selectedImageUrl: typeof selected_image_url === 'string' ? selected_image_url : undefined,
        multi: typeof multi === 'boolean' ? multi : undefined,
        boardId: typeof board_id === 'string' ? board_id : undefined,
        boardHint: typeof board_hint === 'string' ? board_hint : undefined,
      })

      const dtos = await toTileDetailDtoList(result.tiles, true)
      if (dtos.length < result.tiles.length) {
        console.error('Tile create: serialization dropped tiles', {
          expected: result.tiles.length,
          received: dtos.length,
        })
        return internalError('Failed to serialize created tile(s)')
      }
      const skipped = dtos.reduce((sum, dto) => sum + (dto.metadata?.skipped_images ?? 0), 0)
      return NextResponse.json({
        data: dtos,
        ...(skipped > 0 && {
          warnings: [`${skipped} ${skipped === 1 ? 'photo' : 'photos'} could not be saved`],
        }),
        ...(result.matchedBoard && { matched_board: result.matchedBoard }),
        ...(result.suggestions && { suggestions: result.suggestions }),
      }, { status: 201 })
    } catch (error) {
      if (error instanceof TileServiceError) {
        console.warn('Link not saved:', { host: URL.parse(url.trim())?.hostname, code: error.code })
        if (error.statusCode === 413) {
          return payloadTooLarge(error.message)
        }
        // Use the standard { error: { code, message, details? } } envelope
        // shared by every other route. `suggestions` is a sibling field
        // (BOARD_HINT_NO_MATCH attaches the user's boards so the client can
        // re-prompt) and is kept outside `error` to match the rest of the API.
        const body: Record<string, unknown> = {
          error: {
            code: error.code,
            message: error.message,
          },
        }
        if (error.suggestions) {
          body.suggestions = error.suggestions
        }
        return NextResponse.json(body, { status: error.statusCode ?? 400 })
      }
      console.error('Tile creation error:', error)
      return internalError()
    }
  }

  return badRequest('Content-Type must be application/json or multipart/form-data')
}

export async function GET(request: NextRequest) {
  let user
  try {
    const auth = await requireAuth(request, { scope: 'tiles:read' })
    user = auth.user
  } catch (error) {
    return handleAuthError(error)
  }

  const searchParams = request.nextUrl.searchParams
  const cursor = searchParams.get('cursor') || undefined
  const pageSizeParam = searchParams.get('pageSize')
  const pageSize = pageSizeParam ? parseInt(pageSizeParam, 10) : undefined

  if (pageSizeParam && (isNaN(pageSize!) || pageSize! < 1 || pageSize! > 100)) {
    return badRequest('pageSize must be a number between 1 and 100')
  }

  try {
    const { tiles, nextCursor } = await listUserTiles(user.id, { cursor, pageSize })
    const dtos = await toTileDetailDtoList(tiles, true)

    return NextResponse.json({
      data: dtos,
      next_cursor: nextCursor,
    })
  } catch (error) {
    console.error('List tiles error:', error)
    return internalError()
  }
}
