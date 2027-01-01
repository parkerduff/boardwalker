/**
 * Streaming Fetch Module
 *
 * Provides secure fetch operations with:
 * - Streaming byte counters (don't trust Content-Length)
 * - HTML fetch: 2MB limit, text/html or application/xhtml+xml only
 * - Image fetch: 50 MiB limit, image/* only
 * - Connect timeout: 10s
 * - Total timeout: 30s
 * - Max redirects: 5
 * - SSRF protection integration
 */

import { MAX_FILE_SIZE } from './image-limits'
import http, { type IncomingMessage } from 'node:http'
import https from 'node:https'
import type { LookupAddress, LookupOptions } from 'node:dns'
import { validateUrl } from './url-validation'
import { resolveAndValidate } from './ssrf-protection'

// Size limits in bytes
export const MAX_HTML_SIZE = 2 * 1024 * 1024 // 2MB
export const MAX_IMAGE_SIZE = MAX_FILE_SIZE

// Timeouts in milliseconds
export const CONNECT_TIMEOUT_MS = 10_000 // 10s
export const TOTAL_TIMEOUT_MS = 30_000 // 30s

// Redirect limit
export const MAX_REDIRECTS = 5

// Allowed content types
const HTML_CONTENT_TYPES = ['text/html', 'application/xhtml+xml']
const IMAGE_CONTENT_TYPE_PREFIX = 'image/'

export class FetchError extends Error {
  constructor(
    message: string,
    public code: string,
  ) {
    super(message)
    this.name = 'FetchError'
  }
}

export interface SecureFetchOptions {
  maxSize: number
  allowedContentTypes?: string[]
  allowedContentTypePrefix?: string
  accept?: string
}

export interface SecureFetchResult {
  buffer: Buffer
  contentType: string
  finalUrl: string
}

type PinnedLookupCallback = (
  err: NodeJS.ErrnoException | null,
  address: string | LookupAddress[],
  family?: number
) => void

export function createPinnedLookup(addresses: string[]) {
  const pinnedAddresses: LookupAddress[] = addresses.map((address) => ({
    address,
    family: address.includes(':') ? 6 : 4,
  }))

  return (_hostname: string, options: LookupOptions, callback: PinnedLookupCallback): void => {
    const family = options.family === 4 || options.family === 6 ? options.family : undefined
    const matches = family
      ? pinnedAddresses.filter((addr) => addr.family === family)
      : pinnedAddresses

    if (matches.length === 0) {
      const error = new Error('No pinned address for requested family') as NodeJS.ErrnoException
      error.code = 'ENOTFOUND'
      callback(error, '', family)
      return
    }

    if (options.all) {
      callback(null, matches)
      return
    }

    callback(null, matches[0].address, matches[0].family)
  }
}

function normalizeHostnameForRequest(hostname: string): string {
  return hostname.replace(/^\[|\]$/g, '')
}

function headerValue(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null
  return value ?? null
}

function requestWithPinnedDns(
  url: URL,
  addresses: string[],
  signal: AbortSignal,
  accept: string
): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const transport = url.protocol === 'https:' ? https : http
    const request = transport.request(
      {
        protocol: url.protocol,
        hostname: normalizeHostnameForRequest(url.hostname),
        port: url.port || undefined,
        path: `${url.pathname}${url.search}`,
        method: 'GET',
        headers: {
          'User-Agent': 'Boardwalker/1.0 (URL Preview)',
          Accept: accept,
        },
        lookup: createPinnedLookup(addresses),
        signal,
      },
      (response) => {
        // Response headers received: connect+TLS+TTFB all succeeded.
        // Clear the connect watchdog so it can't fire mid-stream.
        clearTimeout(connectTimer)
        resolve(response)
      }
    )

    // Connect watchdog: separate from the total timeout (which is enforced
    // via AbortController in the caller). If the socket hasn't received
    // response headers within CONNECT_TIMEOUT_MS, destroy the request so
    // dead/slow upstreams don't sit on a worker for the full 30s budget.
    const connectTimer = setTimeout(() => {
      request.destroy(new FetchError(`Connect timeout after ${CONNECT_TIMEOUT_MS / 1000}s`, 'CONNECT_TIMEOUT'))
    }, CONNECT_TIMEOUT_MS)

    request.on('error', (err) => {
      clearTimeout(connectTimer)
      reject(err)
    })
    request.end()
  })
}

/**
 * Fetch a URL with security protections:
 * - URL validation
 * - SSRF protection (DNS resolution, IP validation)
 * - Streaming byte counter
 * - Size limits enforced on actual bytes, not Content-Length
 */
export async function secureFetch(url: string, options: SecureFetchOptions): Promise<SecureFetchResult> {
  // Validate URL format
  const urlValidation = validateUrl(url)
  if (!urlValidation.valid || !urlValidation.url) {
    throw new FetchError(urlValidation.error || 'Invalid URL', 'INVALID_URL')
  }

  let currentUrl = urlValidation.url
  let redirectCount = 0

  // Single deadline covering the entire request including all redirect hops.
  // Per-hop AbortControllers would let a redirect chain reset the timeout on
  // every hop, multiplying the worst-case worker hold time by MAX_REDIRECTS+1.
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), TOTAL_TIMEOUT_MS)

  try {
    while (true) {
      // Validate hostname (SSRF protection) - re-resolve before each fetch
      const dnsValidation = await resolveAndValidate(currentUrl.hostname)
      if (!dnsValidation.valid) {
        throw new FetchError(dnsValidation.error || 'DNS validation failed', 'SSRF_BLOCKED')
      }

      try {
        const response = await requestWithPinnedDns(
          currentUrl,
          dnsValidation.addresses ?? [],
          controller.signal,
          options.accept ?? (options.allowedContentTypePrefix === IMAGE_CONTENT_TYPE_PREFIX ? 'image/*' : 'text/html,application/xhtml+xml')
        )

        // Handle redirects manually (to validate each hop)
        const statusCode = response.statusCode ?? 0
        if (statusCode >= 300 && statusCode < 400) {
          response.resume()
          const location = headerValue(response.headers.location)
          if (!location) {
            throw new FetchError('Redirect without Location header', 'REDIRECT_ERROR')
          }

          redirectCount++
          if (redirectCount > MAX_REDIRECTS) {
            throw new FetchError(`Too many redirects (max ${MAX_REDIRECTS})`, 'TOO_MANY_REDIRECTS')
          }

          // Resolve redirect URL
          const redirectUrl = new URL(location, currentUrl)
          const redirectValidation = validateUrl(redirectUrl.toString())
          if (!redirectValidation.valid || !redirectValidation.url) {
            throw new FetchError(redirectValidation.error || 'Invalid redirect URL', 'INVALID_REDIRECT')
          }

          currentUrl = redirectValidation.url
          continue
        }

        if (statusCode < 200 || statusCode >= 300) {
          response.resume()
          throw new FetchError(`HTTP error: ${statusCode}`, 'HTTP_ERROR')
        }

        // Validate content type
        const contentType = headerValue(response.headers['content-type']) || ''
        const mimeType = contentType.split(';')[0].trim().toLowerCase()

        if (options.allowedContentTypes) {
          if (!options.allowedContentTypes.includes(mimeType)) {
            throw new FetchError(`Content-Type not allowed: ${mimeType}. Expected: ${options.allowedContentTypes.join(', ')}`, 'INVALID_CONTENT_TYPE')
          }
        } else if (options.allowedContentTypePrefix) {
          if (!mimeType.startsWith(options.allowedContentTypePrefix)) {
            throw new FetchError(`Content-Type not allowed: ${mimeType}. Expected: ${options.allowedContentTypePrefix}*`, 'INVALID_CONTENT_TYPE')
          }
        }

        // Stream with byte counting
        const chunks: Uint8Array[] = []
        let totalBytes = 0

        for await (const chunk of response) {
          const value = typeof chunk === 'string' ? Buffer.from(chunk) : chunk
          totalBytes += value.length
          if (totalBytes > options.maxSize) {
            response.destroy()
            throw new FetchError(`Response exceeds size limit of ${formatBytes(options.maxSize)} (received ${formatBytes(totalBytes)}+)`, 'SIZE_EXCEEDED')
          }

          chunks.push(value)
        }

        // Combine chunks into a single buffer. `Buffer.concat` accepts
        // Uint8Array entries directly; wrapping each chunk in `Buffer.from`
        // first would copy every chunk an extra time.
        const buffer = Buffer.concat(chunks, totalBytes)

        return {
          buffer,
          contentType: mimeType,
          finalUrl: currentUrl.toString(),
        }
      } catch (error) {
        if (error instanceof FetchError) {
          throw error
        }

        if (error instanceof Error) {
          if (error.name === 'AbortError') {
            throw new FetchError(`Request timeout after ${TOTAL_TIMEOUT_MS / 1000}s`, 'TIMEOUT')
          }
          throw new FetchError(`Fetch failed: ${error.message}`, 'FETCH_ERROR')
        }

        throw new FetchError('Unknown fetch error', 'UNKNOWN_ERROR')
      }
    }
  } finally {
    clearTimeout(timeoutId)
  }
}

/**
 * Fetch HTML content with security protections
 */
export async function fetchHtml(url: string): Promise<{ html: string; finalUrl: string }> {
  const result = await secureFetch(url, {
    maxSize: MAX_HTML_SIZE,
    allowedContentTypes: HTML_CONTENT_TYPES,
  })

  return {
    html: result.buffer.toString('utf-8'),
    finalUrl: result.finalUrl,
  }
}

/**
 * Fetch JSON text with security protections
 */
export async function fetchJson(url: string): Promise<string> {
  const { buffer } = await secureFetch(url, {
    maxSize: MAX_HTML_SIZE,
    allowedContentTypes: ['application/json'],
    accept: 'application/json',
  })
  return buffer.toString('utf-8')
}

/**
 * Fetch image content with security protections
 */
export async function fetchImage(url: string): Promise<SecureFetchResult> {
  return secureFetch(url, {
    maxSize: MAX_IMAGE_SIZE,
    allowedContentTypePrefix: IMAGE_CONTENT_TYPE_PREFIX,
  })
}

/**
 * Format bytes to human-readable string
 */
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
