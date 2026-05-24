/**
 * Upload Validation Module
 *
 * Validates uploaded/fetched images with security requirements:
 * - Magic bytes validation (file signature)
 * - SVG rejection (XSS vector)
 * - Max file size: 20MB
 * - Max pixel dimensions: 16384 x 16384
 * - Fail-early: read headers before full decode
 * - EXIF/GPS/XMP/IPTC metadata stripping
 * - Animated image limits: max 500 frames, max 30s duration
 */

import sharp from 'sharp'

// Size limits
export const MAX_FILE_SIZE = 20 * 1024 * 1024 // 20MB
export const MAX_DIMENSION = 16384 // 16384 x 16384 max
export const MAX_ANIMATED_FRAMES = 500
export const MAX_ANIMATED_DURATION_MS = 30_000 // 30 seconds

// Supported image formats (raster only, no SVG)
const SUPPORTED_FORMATS = new Set(['jpeg', 'png', 'webp', 'gif', 'avif', 'tiff'])
const ANIMATED_FORMATS = new Set(['gif', 'webp'])

// Magic bytes for format detection
const MAGIC_BYTES: Record<string, { bytes: number[]; offset?: number }> = {
  jpeg: { bytes: [0xff, 0xd8, 0xff] },
  png: { bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  gif: { bytes: [0x47, 0x49, 0x46, 0x38] }, // GIF87a or GIF89a
  webp: { bytes: [0x52, 0x49, 0x46, 0x46], offset: 0 }, // RIFF header, need to check for WEBP at offset 8
  bmp: { bytes: [0x42, 0x4d] },
  tiff_le: { bytes: [0x49, 0x49, 0x2a, 0x00] }, // Little-endian
  tiff_be: { bytes: [0x4d, 0x4d, 0x00, 0x2a] }, // Big-endian
  avif: { bytes: [0x00, 0x00, 0x00], offset: 0 }, // Check ftyp box for avif
}

// SVG detection patterns (security: must reject)
const SVG_PATTERNS = [
  Buffer.from('<?xml'),
  Buffer.from('<svg'),
  Buffer.from('<!DOCTYPE svg'),
]

export class ValidationError extends Error {
  constructor(
    message: string,
    public code: string,
  ) {
    super(message)
    this.name = 'ValidationError'
  }
}

export interface ImageMetadata {
  width: number
  height: number
  format: string
  animated: boolean
  frames?: number
  pages?: number
  durationMs?: number
  bytesOriginal: number
}

export interface ValidatedImage {
  buffer: Buffer
  metadata: ImageMetadata
}

export interface ImageVariants {
  thumbnail: Buffer
  display: Buffer | null
  original: Buffer
  metadata: ImageMetadata
}

/**
 * Check if buffer starts with specific bytes at given offset
 */
function matchesMagicBytes(buffer: Buffer, bytes: number[], offset = 0): boolean {
  if (buffer.length < offset + bytes.length) return false
  for (let i = 0; i < bytes.length; i++) {
    if (buffer[offset + i] !== bytes[i]) return false
  }
  return true
}

/**
 * Detect format from magic bytes
 *
 * Raster magic bytes are checked first so that a JPEG/PNG/etc whose first 100
 * bytes happen to contain `<?xml` or `<svg` (e.g. some XMP-bearing JPEGs) is
 * classified by its true binary signature rather than mis-classified as SVG.
 * SVG detection runs only when no raster signature matches.
 */
export function detectFormat(buffer: Buffer): string | null {
  // JPEG
  if (matchesMagicBytes(buffer, MAGIC_BYTES.jpeg.bytes)) return 'jpeg'

  // PNG
  if (matchesMagicBytes(buffer, MAGIC_BYTES.png.bytes)) return 'png'

  // GIF
  if (matchesMagicBytes(buffer, MAGIC_BYTES.gif.bytes)) return 'gif'

  // WebP (RIFF....WEBP)
  if (matchesMagicBytes(buffer, MAGIC_BYTES.webp.bytes) && buffer.length >= 12) {
    if (buffer.toString('ascii', 8, 12) === 'WEBP') return 'webp'
  }

  // TIFF
  if (matchesMagicBytes(buffer, MAGIC_BYTES.tiff_le.bytes)) return 'tiff'
  if (matchesMagicBytes(buffer, MAGIC_BYTES.tiff_be.bytes)) return 'tiff'

  // AVIF (ftyp box containing 'avif' or 'avis')
  if (buffer.length >= 12 && buffer.toString('ascii', 4, 8) === 'ftyp') {
    const brand = buffer.toString('ascii', 8, 12)
    if (brand === 'avif' || brand === 'avis') return 'avif'
  }

  // BMP (not supported for output, but detect)
  if (matchesMagicBytes(buffer, MAGIC_BYTES.bmp.bytes)) return 'bmp'

  // SVG detection (security rejection). Run last so raster files that
  // happen to contain XML-looking strings in EXIF/XMP/iTXt don't get
  // mis-classified.
  for (const pattern of SVG_PATTERNS) {
    if (buffer.subarray(0, 100).includes(pattern)) {
      return 'svg'
    }
  }

  return null
}

/**
 * Validate magic bytes match declared content type
 */
export function validateMagicBytes(buffer: Buffer, declaredMime?: string): { valid: boolean; detected: string | null; error?: string } {
  const detected = detectFormat(buffer)

  // SVG is always rejected
  if (detected === 'svg') {
    return { valid: false, detected, error: 'SVG files are not supported (security restriction)' }
  }

  // Unknown format
  if (!detected) {
    return { valid: false, detected: null, error: 'Unable to detect image format from file contents' }
  }

  // Check if format is supported
  if (!SUPPORTED_FORMATS.has(detected)) {
    return { valid: false, detected, error: `Image format not supported: ${detected}` }
  }

  // Validate against declared MIME type if provided
  if (declaredMime) {
    const declaredFormat = mimeToFormat(declaredMime)
    if (declaredFormat && declaredFormat !== detected) {
      return { valid: false, detected, error: `File content (${detected}) does not match declared type (${declaredFormat})` }
    }
  }

  return { valid: true, detected }
}

/**
 * Convert MIME type to format name
 */
function mimeToFormat(mime: string): string | null {
  const type = mime.split(';')[0].trim().toLowerCase()
  if (type === 'image/jpeg' || type === 'image/jpg') return 'jpeg'
  if (type === 'image/png') return 'png'
  if (type === 'image/gif') return 'gif'
  if (type === 'image/webp') return 'webp'
  if (type === 'image/avif') return 'avif'
  if (type === 'image/tiff') return 'tiff'
  if (type === 'image/svg+xml') return 'svg'
  if (type === 'image/bmp') return 'bmp'
  return null
}

/**
 * Validate image dimensions and extract metadata (fail-early)
 * Reads only headers, doesn't decode full image
 */
export async function validateDimensions(buffer: Buffer): Promise<ImageMetadata> {
  try {
    const image = sharp(buffer)
    const meta = await image.metadata()

    if (!meta.width || !meta.height) {
      throw new ValidationError('Unable to determine image dimensions', 'NO_DIMENSIONS')
    }

    if (meta.width > MAX_DIMENSION || meta.height > MAX_DIMENSION) {
      throw new ValidationError(`Image dimensions (${meta.width}x${meta.height}) exceed maximum (${MAX_DIMENSION}x${MAX_DIMENSION})`, 'DIMENSIONS_EXCEEDED')
    }

    const format = meta.format
    if (!format || !SUPPORTED_FORMATS.has(format)) {
      throw new ValidationError(`Unsupported image format: ${format}`, 'UNSUPPORTED_FORMAT')
    }

    // Check for animation
    const pages = meta.pages || 1
    const animated = pages > 1 && ANIMATED_FORMATS.has(format)

    // Validate animated limits
    if (animated) {
      if (pages > MAX_ANIMATED_FRAMES) {
        throw new ValidationError(`Animated image has too many frames (${pages}, max ${MAX_ANIMATED_FRAMES})`, 'TOO_MANY_FRAMES')
      }

      // Calculate duration from delay if available
      const delay = meta.delay
      if (delay) {
        // delay is array of ms per frame
        const totalMs = Array.isArray(delay) ? delay.reduce((a, b) => a + (b || 100), 0) : delay * pages
        if (totalMs > MAX_ANIMATED_DURATION_MS) {
          throw new ValidationError(`Animated image duration (${totalMs}ms) exceeds maximum (${MAX_ANIMATED_DURATION_MS}ms)`, 'DURATION_EXCEEDED')
        }
      }
    }

    return {
      width: meta.width,
      height: meta.height,
      format,
      animated,
      frames: pages,
      pages,
      bytesOriginal: buffer.length,
    }
  } catch (error) {
    if (error instanceof ValidationError) throw error
    if (error instanceof Error) {
      throw new ValidationError(`Failed to read image: ${error.message}`, 'INVALID_IMAGE')
    }
    throw new ValidationError('Failed to read image', 'INVALID_IMAGE')
  }
}

/**
 * Full validation pipeline for uploaded/fetched images
 */
export async function validateImage(buffer: Buffer, declaredMime?: string): Promise<ValidatedImage> {
  // Check file size
  if (buffer.length > MAX_FILE_SIZE) {
    throw new ValidationError(`File size (${formatBytes(buffer.length)}) exceeds maximum (${formatBytes(MAX_FILE_SIZE)})`, 'FILE_TOO_LARGE')
  }

  // Validate magic bytes
  const magicResult = validateMagicBytes(buffer, declaredMime)
  if (!magicResult.valid) {
    throw new ValidationError(magicResult.error || 'Invalid image format', 'INVALID_FORMAT')
  }

  // Validate dimensions and extract metadata (fail-early)
  const metadata = await validateDimensions(buffer)

  return { buffer, metadata }
}

/**
 * Generate image variants with metadata stripping:
 * - thumbnail: 400px max dimension, WebP
 * - display: 1600px max dimension, WebP (null for animated)
 * - original: metadata-stripped, original format preserved
 */
export async function generateVariants(validated: ValidatedImage): Promise<ImageVariants> {
  const { buffer, metadata } = validated

  // Generate thumbnail (always static WebP, 400px max)
  const thumbnail = await sharp(buffer, { animated: false })
    .resize(400, 400, { fit: 'inside', withoutEnlargement: true })
    .rotate() // Auto-rotate based on EXIF orientation (before stripping)
    .webp({ quality: 80 })
    .toBuffer()

  // Generate display variant (only for non-animated)
  let display: Buffer | null = null
  if (!metadata.animated) {
    display = await sharp(buffer)
      .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
      .rotate()
      .webp({ quality: 85 })
      .toBuffer()
  }

  // Generate metadata-stripped original.
  //
  // For static images `.rotate()` applies EXIF orientation, which physically
  // swaps width/height for orientations 5-8 (portrait phone photos). We must
  // persist the *post-rotation* dimensions, otherwise downstream layout
  // (masonry, <img width/height>, oEmbed aspect math) renders the wrong
  // aspect ratio. Capture sharp's output info instead of re-using the
  // pre-rotation `metadata.width/height`.
  let original: Buffer
  let outputWidth = metadata.width
  let outputHeight = metadata.height
  if (metadata.animated) {
    // Animated path doesn't call .rotate(); dims stay the same as input.
    original = await sharp(buffer, { animated: true }).toBuffer()
  } else {
    const sharpInstance = sharp(buffer).rotate()

    let result: { data: Buffer; info: sharp.OutputInfo }
    switch (metadata.format) {
      case 'jpeg':
        result = await sharpInstance.jpeg({ quality: 95 }).toBuffer({ resolveWithObject: true })
        break
      case 'png':
        result = await sharpInstance.png().toBuffer({ resolveWithObject: true })
        break
      case 'webp':
        result = await sharpInstance.webp({ quality: 95 }).toBuffer({ resolveWithObject: true })
        break
      default:
        // Convert others to webp for safety
        result = await sharpInstance.webp({ quality: 95 }).toBuffer({ resolveWithObject: true })
    }
    original = result.data
    outputWidth = result.info.width
    outputHeight = result.info.height
  }

  return {
    thumbnail,
    display,
    original,
    metadata: {
      ...metadata,
      width: outputWidth,
      height: outputHeight,
      bytesOriginal: original.length,
    },
  }
}

/**
 * Format bytes to human-readable string
 */
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
