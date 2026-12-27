/**
 * Upload Validation Unit Tests
 *
 * Tests image validation including magic bytes, format detection, and size limits.
 */

import { randomBytes } from 'node:crypto'
import sharp from 'sharp'
import { describe, it, expect } from 'vitest'
import {
  detectFormat,
  generateVariants,
  validateMagicBytes,
  validateDimensions,
  validateImage,
  MAX_FILE_SIZE,
  MAX_DIMENSION,
  MAX_ANIMATED_FRAMES,
  ValidationError,
} from './upload-validation'

// Test image buffers (minimal valid headers)
const JPEG_HEADER = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])
const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const GIF_HEADER = Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]) // GIF89a
const WEBP_HEADER = Buffer.from([
  0x52,
  0x49,
  0x46,
  0x46, // RIFF
  0x00,
  0x00,
  0x00,
  0x00, // file size (placeholder)
  0x57,
  0x45,
  0x42,
  0x50, // WEBP
])
const SVG_XML = Buffer.from('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"></svg>')
const SVG_DIRECT = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')
const RANDOM_BYTES = Buffer.from([0x00, 0x01, 0x02, 0x03, 0x04, 0x05])

describe('upload validation - format detection', () => {
  describe('detectFormat', () => {
    it('detects JPEG format', () => {
      expect(detectFormat(JPEG_HEADER)).toBe('jpeg')
    })

    it('detects PNG format', () => {
      expect(detectFormat(PNG_HEADER)).toBe('png')
    })

    it('detects GIF format', () => {
      expect(detectFormat(GIF_HEADER)).toBe('gif')
    })

    it('detects WebP format', () => {
      expect(detectFormat(WEBP_HEADER)).toBe('webp')
    })

    it('detects SVG from XML declaration', () => {
      expect(detectFormat(SVG_XML)).toBe('svg')
    })

    it('detects SVG from direct svg tag', () => {
      expect(detectFormat(SVG_DIRECT)).toBe('svg')
    })

    it('returns null for unknown format', () => {
      expect(detectFormat(RANDOM_BYTES)).toBeNull()
    })
  })
})

describe('upload validation - magic bytes', () => {
  describe('validateMagicBytes', () => {
    it('validates JPEG magic bytes', () => {
      const result = validateMagicBytes(JPEG_HEADER)
      expect(result.valid).toBe(true)
      expect(result.detected).toBe('jpeg')
    })

    it('validates PNG magic bytes', () => {
      const result = validateMagicBytes(PNG_HEADER)
      expect(result.valid).toBe(true)
      expect(result.detected).toBe('png')
    })

    it('validates GIF magic bytes', () => {
      const result = validateMagicBytes(GIF_HEADER)
      expect(result.valid).toBe(true)
      expect(result.detected).toBe('gif')
    })

    it('validates WebP magic bytes', () => {
      const result = validateMagicBytes(WEBP_HEADER)
      expect(result.valid).toBe(true)
      expect(result.detected).toBe('webp')
    })

    it('rejects SVG (security restriction)', () => {
      const result = validateMagicBytes(SVG_XML)
      expect(result.valid).toBe(false)
      expect(result.detected).toBe('svg')
      expect(result.error).toContain('SVG')
      expect(result.error).toContain('security')
    })

    it('rejects SVG without XML declaration', () => {
      const result = validateMagicBytes(SVG_DIRECT)
      expect(result.valid).toBe(false)
      expect(result.detected).toBe('svg')
    })

    it('rejects unknown format', () => {
      const result = validateMagicBytes(RANDOM_BYTES)
      expect(result.valid).toBe(false)
      expect(result.detected).toBeNull()
      expect(result.error).toContain('Unable to detect')
    })

    it('validates declared MIME type matches content', () => {
      const result = validateMagicBytes(JPEG_HEADER, 'image/jpeg')
      expect(result.valid).toBe(true)
    })

    it('rejects when declared MIME type does not match content', () => {
      const result = validateMagicBytes(JPEG_HEADER, 'image/png')
      expect(result.valid).toBe(false)
      expect(result.error).toContain('does not match')
    })

    it('accepts when declared MIME type is not recognized', () => {
      // Unknown MIME types are not validated against
      const result = validateMagicBytes(JPEG_HEADER, 'application/octet-stream')
      expect(result.valid).toBe(true)
    })
  })
})

describe('upload validation - size limits', () => {
  it('exports correct MAX_FILE_SIZE (50 MiB)', () => {
    expect(MAX_FILE_SIZE).toBe(50 * 1024 * 1024)
  })

  it('exports correct MAX_DIMENSION (16384)', () => {
    expect(MAX_DIMENSION).toBe(16384)
  })

  it('exports correct MAX_ANIMATED_FRAMES (500)', () => {
    expect(MAX_ANIMATED_FRAMES).toBe(500)
  })
})

describe('upload validation - validateImage', () => {
  it('rejects oversized files', async () => {
    // Create a buffer larger than MAX_FILE_SIZE
    const oversizedBuffer = Buffer.alloc(MAX_FILE_SIZE + 1)
    // Add JPEG header
    JPEG_HEADER.copy(oversizedBuffer)

    await expect(validateImage(oversizedBuffer)).rejects.toThrow(ValidationError)
    await expect(validateImage(oversizedBuffer)).rejects.toThrow(/exceeds maximum/)
  })

  it('rejects SVG files', async () => {
    await expect(validateImage(SVG_XML)).rejects.toThrow(ValidationError)
    await expect(validateImage(SVG_XML)).rejects.toThrow(/SVG/)
  })

  it('rejects unknown formats', async () => {
    await expect(validateImage(RANDOM_BYTES)).rejects.toThrow(ValidationError)
  })
})

describe('upload validation - validateDimensions', () => {
  // Create a minimal valid 1x1 PNG for dimension testing
  const VALID_1X1_PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  )

  it('extracts dimensions from valid PNG', async () => {
    const metadata = await validateDimensions(VALID_1X1_PNG)
    expect(metadata.width).toBe(1)
    expect(metadata.height).toBe(1)
    expect(metadata.format).toBe('png')
    expect(metadata.animated).toBe(false)
  })

  it('rejects invalid image data', async () => {
    await expect(validateDimensions(RANDOM_BYTES)).rejects.toThrow(ValidationError)
    await expect(validateDimensions(RANDOM_BYTES)).rejects.toThrow(/Failed to read/)
  })

  it('rejects empty buffer', async () => {
    await expect(validateDimensions(Buffer.alloc(0))).rejects.toThrow(ValidationError)
  })
})

describe('upload validation - full pipeline', () => {
  // Create a minimal valid 1x1 PNG
  const VALID_1X1_PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  )

  it('validates a proper PNG image', async () => {
    const result = await validateImage(VALID_1X1_PNG)
    expect(result.metadata.width).toBe(1)
    expect(result.metadata.height).toBe(1)
    expect(result.metadata.format).toBe('png')
    expect(result.buffer).toEqual(VALID_1X1_PNG)
  })

  it('validates declared MIME type', async () => {
    const result = await validateImage(VALID_1X1_PNG, 'image/png')
    expect(result.metadata.format).toBe('png')
  })

  it('rejects mismatched MIME type', async () => {
    await expect(validateImage(VALID_1X1_PNG, 'image/jpeg')).rejects.toThrow(ValidationError)
  })
})

describe('stored still images', () => {
  it('fits a large transparent PNG into 10 MiB and reports its encoded format', async () => {
    const raw = { width: 1800, height: 1600, channels: 4 as const }
    const png = await sharp(randomBytes(raw.width * raw.height * raw.channels), { raw }).png().toBuffer()
    expect(png.length).toBeGreaterThan(10 * 1024 * 1024)

    const { original, metadata } = await generateVariants(await validateImage(png))
    expect(original.length).toBeLessThanOrEqual(10 * 1024 * 1024)
    expect(metadata).toMatchObject({ format: 'webp', bytesOriginal: original.length })
    expect(await sharp(original).metadata()).toMatchObject({
      width: raw.width,
      height: raw.height,
      format: metadata.format,
      hasAlpha: true,
    })
  }, 15000)
})
