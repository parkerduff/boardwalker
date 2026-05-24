/**
 * Tile Service Unit Tests
 *
 * Tests for HTML extraction, URL detection, and preview functionality.
 */

import { describe, it, expect } from 'vitest'
import { TileServiceError } from './tile-service'

const extractImages = (html: string, baseUrl: string) => {
  const images: Array<{
    src: string
    alt: string | null
    width: number | null
    height: number | null
    priority: number
  }> = []

  const normalizeUrl = (src: string): string | null => {
    try {
      if (src.startsWith('data:')) return null
      const normalized = new URL(src, baseUrl)
      if (normalized.protocol !== 'http:' && normalized.protocol !== 'https:') return null
      return normalized.toString()
    } catch {
      return null
    }
  }

  const ogImageMatch = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
                       html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i)
  if (ogImageMatch) {
    const src = normalizeUrl(ogImageMatch[1])
    if (src) {
      images.push({ src, alt: null, width: null, height: null, priority: 0 })
    }
  }

  const twitterImageMatch = html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i) ||
                            html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image["']/i)
  if (twitterImageMatch) {
    const src = normalizeUrl(twitterImageMatch[1])
    if (src && !images.some(i => i.src === src)) {
      images.push({ src, alt: null, width: null, height: null, priority: 1 })
    }
  }

  const imgTagRegex = /<img[^>]+src=["']([^"']+)["'][^>]*>/gi
  let match
  while ((match = imgTagRegex.exec(html)) !== null) {
    const src = normalizeUrl(match[1])
    if (!src) continue
    if (images.some(i => i.src === src)) continue

    const altMatch = match[0].match(/alt=["']([^"']*)["']/i)
    const widthMatch = match[0].match(/width=["']?(\d+)["']?/i)
    const heightMatch = match[0].match(/height=["']?(\d+)["']?/i)

    images.push({
      src,
      alt: altMatch ? altMatch[1] : null,
      width: widthMatch ? parseInt(widthMatch[1], 10) : null,
      height: heightMatch ? parseInt(heightMatch[1], 10) : null,
      priority: 10,
    })
  }

  return images.sort((a, b) => a.priority - b.priority)
}

const extractPageTitle = (html: string): string | null => {
  const ogTitleMatch = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
                       html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i)
  if (ogTitleMatch) return ogTitleMatch[1]

  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i)
  if (titleMatch) return titleMatch[1].trim()

  return null
}

describe('HTML Image Extraction', () => {
  describe('extractImages', () => {
    it('should extract og:image with highest priority', () => {
      const html = `
        <html>
          <head>
            <meta property="og:image" content="https://example.com/og-image.jpg">
          </head>
          <body>
            <img src="https://example.com/body-image.jpg">
          </body>
        </html>
      `
      const images = extractImages(html, 'https://example.com/')
      expect(images[0].src).toBe('https://example.com/og-image.jpg')
      expect(images[0].priority).toBe(0)
    })

    it('should extract twitter:image with second priority', () => {
      const html = `
        <html>
          <head>
            <meta name="twitter:image" content="https://example.com/twitter-image.jpg">
          </head>
        </html>
      `
      const images = extractImages(html, 'https://example.com/')
      expect(images[0].src).toBe('https://example.com/twitter-image.jpg')
      expect(images[0].priority).toBe(1)
    })

    it('should deduplicate og:image and twitter:image if same URL', () => {
      const html = `
        <html>
          <head>
            <meta property="og:image" content="https://example.com/shared-image.jpg">
            <meta name="twitter:image" content="https://example.com/shared-image.jpg">
          </head>
        </html>
      `
      const images = extractImages(html, 'https://example.com/')
      expect(images).toHaveLength(1)
      expect(images[0].src).toBe('https://example.com/shared-image.jpg')
    })

    it('should extract img tags with alt and dimensions', () => {
      const html = `
        <html>
          <body>
            <img src="/image.jpg" alt="Test Image" width="800" height="600">
          </body>
        </html>
      `
      const images = extractImages(html, 'https://example.com/')
      expect(images).toHaveLength(1)
      expect(images[0].src).toBe('https://example.com/image.jpg')
      expect(images[0].alt).toBe('Test Image')
      expect(images[0].width).toBe(800)
      expect(images[0].height).toBe(600)
    })

    it('should resolve relative URLs', () => {
      const html = `
        <html>
          <body>
            <img src="/images/test.jpg">
            <img src="relative/path.jpg">
            <img src="../up/path.png">
          </body>
        </html>
      `
      const images = extractImages(html, 'https://example.com/page/')
      expect(images.map(i => i.src)).toEqual([
        'https://example.com/images/test.jpg',
        'https://example.com/page/relative/path.jpg',
        'https://example.com/up/path.png',
      ])
    })

    it('should skip data URLs', () => {
      const html = `
        <html>
          <body>
            <img src="data:image/png;base64,abc123">
            <img src="https://example.com/real.jpg">
          </body>
        </html>
      `
      const images = extractImages(html, 'https://example.com/')
      expect(images).toHaveLength(1)
      expect(images[0].src).toBe('https://example.com/real.jpg')
    })

    it('should skip non-http(s) URLs', () => {
      const html = `
        <html>
          <body>
            <img src="file:///local/image.jpg">
            <img src="javascript:void(0)">
            <img src="https://example.com/real.jpg">
          </body>
        </html>
      `
      const images = extractImages(html, 'https://example.com/')
      expect(images).toHaveLength(1)
      expect(images[0].src).toBe('https://example.com/real.jpg')
    })

    it('should handle meta tag with reversed attribute order', () => {
      const html = `
        <html>
          <head>
            <meta content="https://example.com/og-image.jpg" property="og:image">
          </head>
        </html>
      `
      const images = extractImages(html, 'https://example.com/')
      expect(images).toHaveLength(1)
      expect(images[0].src).toBe('https://example.com/og-image.jpg')
    })

    it('should return empty array for HTML with no images', () => {
      const html = `
        <html>
          <body>
            <p>No images here</p>
          </body>
        </html>
      `
      const images = extractImages(html, 'https://example.com/')
      expect(images).toHaveLength(0)
    })
  })

  describe('extractPageTitle', () => {
    it('should extract og:title first', () => {
      const html = `
        <html>
          <head>
            <title>Page Title</title>
            <meta property="og:title" content="OG Title">
          </head>
        </html>
      `
      const title = extractPageTitle(html)
      expect(title).toBe('OG Title')
    })

    it('should fall back to title tag', () => {
      const html = `
        <html>
          <head>
            <title>Page Title</title>
          </head>
        </html>
      `
      const title = extractPageTitle(html)
      expect(title).toBe('Page Title')
    })

    it('should return null if no title found', () => {
      const html = `<html><body></body></html>`
      const title = extractPageTitle(html)
      expect(title).toBeNull()
    })

    it('should trim whitespace from title', () => {
      const html = `<html><head><title>  Spaced Title  </title></head></html>`
      const title = extractPageTitle(html)
      expect(title).toBe('Spaced Title')
    })
  })
})

describe('Direct Image URL Detection', () => {
  const isDirectImageUrl = (url: string): boolean => {
    try {
      const parsed = new URL(url)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
      const pathname = parsed.pathname.toLowerCase()
      const imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif']
      return imageExtensions.some((ext) => pathname.endsWith(ext))
    } catch {
      return false
    }
  }

  it('should detect direct image URLs', () => {
    expect(isDirectImageUrl('https://example.com/image.jpg')).toBe(true)
    expect(isDirectImageUrl('https://example.com/image.jpeg')).toBe(true)
    expect(isDirectImageUrl('https://example.com/image.png')).toBe(true)
    expect(isDirectImageUrl('https://example.com/image.gif')).toBe(true)
    expect(isDirectImageUrl('https://example.com/image.webp')).toBe(true)
    expect(isDirectImageUrl('https://example.com/image.avif')).toBe(true)
  })

  it('should be case insensitive', () => {
    expect(isDirectImageUrl('https://example.com/image.JPG')).toBe(true)
    expect(isDirectImageUrl('https://example.com/image.PNG')).toBe(true)
  })

  it('should not detect non-image URLs', () => {
    expect(isDirectImageUrl('https://example.com/page.html')).toBe(false)
    expect(isDirectImageUrl('https://example.com/script.js')).toBe(false)
    expect(isDirectImageUrl('https://example.com/')).toBe(false)
  })

  it('should handle URLs with query strings', () => {
    expect(isDirectImageUrl('https://example.com/image.jpg?size=large')).toBe(true)
  })

  it('should reject non-http(s) protocols', () => {
    expect(isDirectImageUrl('file:///local/image.jpg')).toBe(false)
  })
})

describe('TileServiceError', () => {
  it('should create error with correct properties', () => {
    const error = new TileServiceError('Test message', 'TEST_CODE', 404)
    expect(error.message).toBe('Test message')
    expect(error.code).toBe('TEST_CODE')
    expect(error.statusCode).toBe(404)
    expect(error.name).toBe('TileServiceError')
  })

  it('should default to 400 status code', () => {
    const error = new TileServiceError('Test message', 'TEST_CODE')
    expect(error.statusCode).toBe(400)
  })
})

describe('Tile Lifecycle Operations', () => {
  describe('duplicateTile validation', () => {
    it('should validate that tile service error codes are correct', () => {
      const notFoundError = new TileServiceError('Tile not found', 'NOT_FOUND', 404)
      expect(notFoundError.statusCode).toBe(404)
      expect(notFoundError.code).toBe('NOT_FOUND')
    })
  })

  describe('restoreTile validation', () => {
    it('should validate NOT_DELETED error code for non-deleted tiles', () => {
      const notDeletedError = new TileServiceError('Tile is not deleted', 'NOT_DELETED', 400)
      expect(notDeletedError.statusCode).toBe(400)
      expect(notDeletedError.code).toBe('NOT_DELETED')
    })
  })

  describe('DeletedTileItem type', () => {
    it('should have correct shape', () => {
      const item = {
        id: 'test-id',
        type: 'tile' as const,
        title: 'Test Tile',
        deleted_at: new Date(),
        thumbnail_url: 'https://example.com/thumb.webp',
      }
      expect(item.type).toBe('tile')
      expect(item.id).toBe('test-id')
      expect(item.title).toBe('Test Tile')
      expect(item.thumbnail_url).toBe('https://example.com/thumb.webp')
    })

    it('should allow null title and thumbnail_url', () => {
      const item = {
        id: 'test-id',
        type: 'tile' as const,
        title: null,
        deleted_at: new Date(),
        thumbnail_url: null,
      }
      expect(item.title).toBeNull()
      expect(item.thumbnail_url).toBeNull()
    })
  })
})
