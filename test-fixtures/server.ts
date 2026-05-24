/**
 * FIXTURE_ORIGIN Test Server
 *
 * A minimal static file server for URL-ingest testing.
 * Serves deterministic test images and HTML pages at http://127.0.0.1:4010
 *
 * Usage:
 *   npx tsx test-fixtures/server.ts
 *   # or
 *   npm run fixtures
 */

import { createServer, IncomingMessage, ServerResponse } from 'http'
import { readFileSync, existsSync } from 'fs'
import { join, extname } from 'path'
import sharp from 'sharp'

const PORT = 4010
const HOST = '127.0.0.1'
const FIXTURES_DIR = join(import.meta.dirname || __dirname, '.')

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
}

async function generateTestImage(
  width: number,
  height: number,
  format: 'jpeg' | 'png' | 'webp' | 'gif',
  label?: string
): Promise<Buffer> {
  // Create a simple colored rectangle with optional text
  const svg = `
    <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#4F46E5"/>
      <text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" 
            font-family="Arial" font-size="${Math.min(width, height) / 8}" fill="white">
        ${label || `${width}x${height}`}
      </text>
    </svg>
  `

  let pipeline = sharp(Buffer.from(svg))

  switch (format) {
    case 'jpeg':
      pipeline = pipeline.jpeg({ quality: 80 })
      break
    case 'png':
      pipeline = pipeline.png()
      break
    case 'webp':
      pipeline = pipeline.webp()
      break
    case 'gif':
      pipeline = pipeline.gif()
      break
  }

  return pipeline.toBuffer()
}

async function handleRequest(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`)
  const pathname = url.pathname

  console.log(`[${new Date().toISOString()}] ${req.method} ${pathname}`)

  // Dynamic image generation
  const imageMatch = pathname.match(/^\/images\/(\d+)x(\d+)\.(jpg|jpeg|png|webp|gif)$/)
  if (imageMatch) {
    const [, widthStr, heightStr, ext] = imageMatch
    const width = parseInt(widthStr, 10)
    const height = parseInt(heightStr, 10)
    const format = (ext === 'jpg' ? 'jpeg' : ext) as 'jpeg' | 'png' | 'webp' | 'gif'

    try {
      const buffer = await generateTestImage(width, height, format)
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[`.${ext}`] || 'application/octet-stream',
        'Content-Length': buffer.length,
        'Cache-Control': 'no-cache',
      })
      res.end(buffer)
      return
    } catch (err) {
      console.error('Image generation error:', err)
      res.writeHead(500)
      res.end('Image generation failed')
      return
    }
  }

  // Predefined routes
  switch (pathname) {
    case '/direct-image.jpg':
      return serveGeneratedImage(res, 800, 600, 'jpeg', 'Direct Image')

    case '/page-with-og-image.html':
      return serveHtml(res, `
        <!DOCTYPE html>
        <html>
        <head>
          <meta property="og:image" content="http://${HOST}:${PORT}/images/1200x630.jpg">
          <meta property="og:title" content="Test Page with OG Image">
          <title>Test Page</title>
        </head>
        <body>
          <h1>Page with OG Image</h1>
          <p>This page has an og:image meta tag.</p>
        </body>
        </html>
      `)

    case '/page-with-twitter-image.html':
      return serveHtml(res, `
        <!DOCTYPE html>
        <html>
        <head>
          <meta name="twitter:image" content="http://${HOST}:${PORT}/images/1200x675.jpg">
          <title>Test Page with Twitter Image</title>
        </head>
        <body>
          <h1>Page with Twitter Image</h1>
        </body>
        </html>
      `)

    case '/page-with-multiple-images.html':
      return serveHtml(res, `
        <!DOCTYPE html>
        <html>
        <head>
          <meta property="og:image" content="http://${HOST}:${PORT}/images/1200x630.jpg">
          <title>Multi-Image Page</title>
        </head>
        <body>
          <h1>Page with Multiple Images</h1>
          <img src="http://${HOST}:${PORT}/images/800x600.jpg" alt="Image 1">
          <img src="http://${HOST}:${PORT}/images/600x400.jpg" alt="Image 2">
          <img src="http://${HOST}:${PORT}/images/400x300.jpg" alt="Image 3">
          <img src="http://${HOST}:${PORT}/images/50x50.png" alt="Too small">
        </body>
        </html>
      `)

    case '/page-without-images.html':
      return serveHtml(res, `
        <!DOCTYPE html>
        <html>
        <head><title>No Images</title></head>
        <body>
          <h1>Page Without Images</h1>
          <p>This page has no images at all.</p>
        </body>
        </html>
      `)

    case '/page-with-only-small-images.html':
      return serveHtml(res, `
        <!DOCTYPE html>
        <html>
        <head><title>Small Images Only</title></head>
        <body>
          <h1>Page with Only Small Images</h1>
          <img src="http://${HOST}:${PORT}/images/50x50.png" alt="Icon 1">
          <img src="http://${HOST}:${PORT}/images/16x16.png" alt="Icon 2">
          <img src="http://${HOST}:${PORT}/images/1x1.gif" alt="Tracking pixel">
        </body>
        </html>
      `)

    case '/animated.gif':
      // Return a simple animated GIF (2 frames)
      return serveAnimatedGif(res)

    case '/health':
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ status: 'ok', port: PORT }))
      return

    default:
      // Try serving static file
      const filePath = join(FIXTURES_DIR, pathname)
      if (existsSync(filePath)) {
        const ext = extname(filePath)
        const content = readFileSync(filePath)
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Content-Length': content.length,
        })
        res.end(content)
        return
      }

      res.writeHead(404)
      res.end('Not Found')
  }
}

async function serveGeneratedImage(
  res: ServerResponse,
  width: number,
  height: number,
  format: 'jpeg' | 'png' | 'webp' | 'gif',
  label?: string
) {
  try {
    const buffer = await generateTestImage(width, height, format, label)
    const ext = format === 'jpeg' ? '.jpg' : `.${format}`
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext],
      'Content-Length': buffer.length,
      'Cache-Control': 'no-cache',
    })
    res.end(buffer)
  } catch (err) {
    console.error('Error generating image:', err)
    res.writeHead(500)
    res.end('Failed to generate image')
  }
}

function serveHtml(res: ServerResponse, html: string) {
  res.writeHead(200, {
    'Content-Type': 'text/html',
    'Content-Length': Buffer.byteLength(html),
    'Cache-Control': 'no-cache',
  })
  res.end(html)
}

async function serveAnimatedGif(res: ServerResponse) {
  // Generate a simple 2-frame animated GIF
  const frame1 = await sharp({
    create: { width: 200, height: 200, channels: 4, background: { r: 79, g: 70, b: 229, alpha: 1 } },
  })
    .png()
    .toBuffer()

  const frame2 = await sharp({
    create: { width: 200, height: 200, channels: 4, background: { r: 236, g: 72, b: 153, alpha: 1 } },
  })
    .png()
    .toBuffer()

  // For simplicity, just serve a single frame as GIF
  // True animated GIF generation requires a more complex approach
  const buffer = await sharp(frame1).gif().toBuffer()

  res.writeHead(200, {
    'Content-Type': 'image/gif',
    'Content-Length': buffer.length,
    'Cache-Control': 'no-cache',
  })
  res.end(buffer)
}

const server = createServer((req, res) => {
  handleRequest(req, res).catch((err) => {
    console.error('Request handler error:', err)
    res.writeHead(500)
    res.end('Internal Server Error')
  })
})

server.listen(PORT, HOST, () => {
  console.log(`\n🧪 Fixture server running at http://${HOST}:${PORT}`)
  console.log('\nAvailable routes:')
  console.log('  GET /health                           - Health check')
  console.log('  GET /direct-image.jpg                 - Direct image URL')
  console.log('  GET /page-with-og-image.html          - Page with og:image')
  console.log('  GET /page-with-twitter-image.html     - Page with twitter:image')
  console.log('  GET /page-with-multiple-images.html   - Page with multiple images')
  console.log('  GET /page-without-images.html         - Page with no images')
  console.log('  GET /page-with-only-small-images.html - Page with only small images')
  console.log('  GET /animated.gif                     - Animated GIF')
  console.log('  GET /images/{width}x{height}.{ext}    - Dynamic image generation')
  console.log('\nExamples:')
  console.log(`  curl http://${HOST}:${PORT}/health`)
  console.log(`  curl http://${HOST}:${PORT}/images/800x600.jpg -o test.jpg`)
  console.log('')
})

process.on('SIGINT', () => {
  console.log('\nShutting down fixture server...')
  server.close()
  process.exit(0)
})
