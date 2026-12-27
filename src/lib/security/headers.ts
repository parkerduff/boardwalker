/**
 * Security Headers Module
 *
 * Provides Content-Security-Policy and CORS configuration for the application.
 */

import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { IS_LOCAL_OR_TEST } from '@/lib/env'

/**
 * Content-Security-Policy directives
 */
export function getCSPDirectives(): string {
  // Supabase storage signed URLs are served from the project hostname itself
  // (https://<project>.supabase.co/storage/v1/object/sign/...), not a
  // separate `storage.<project>` host. Allow the project hostname for images
  // and any *.supabase.co for connect (auth, REST, realtime).
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
  let supabaseImgOrigin = ''
  if (supabaseUrl) {
    try {
      supabaseImgOrigin = new URL(supabaseUrl).origin
    } catch {
      // ignore malformed URL; fall through with empty origin
    }
  }

  const connectSources = ["'self'", 'https://*.supabase.co']
  // Save and Copy fetch the same signed image, including on custom domains.
  if (supabaseImgOrigin.startsWith('https://') || (
    IS_LOCAL_OR_TEST && supabaseImgOrigin.startsWith('http://') &&
    ['localhost', '127.0.0.1', '[::1]'].includes(new URL(supabaseImgOrigin).hostname)
  )) {
    connectSources.push(supabaseImgOrigin)
  }

  const imgSources = ['blob:']
  if (supabaseImgOrigin) imgSources.push(supabaseImgOrigin)
  if (IS_LOCAL_OR_TEST) imgSources.push('data:')

  // Next.js (App Router + RSC) injects inline `<script>` tags for hydration
  // payloads (`self.__next_f.push(...)`) on every page. Without nonces wired
  // through every render, the only way to keep hydration working is to allow
  // 'unsafe-inline' in script-src. In dev mode, Fast Refresh additionally
  // requires 'unsafe-eval'. Switch to a nonce-based policy if/when we add
  // middleware nonce injection.
  const scriptSrc = ["'self'", "'unsafe-inline'"]
  if (IS_LOCAL_OR_TEST) scriptSrc.push("'unsafe-eval'")

  const directives: string[] = [
    "default-src 'self'",
    `script-src ${scriptSrc.join(' ')}`,
    "style-src 'self' 'unsafe-inline'", // inline styles needed for Tailwind
    `img-src 'self' ${imgSources.join(' ')}`.trim(),
    "font-src 'self'",
    `connect-src ${connectSources.join(' ')}`,
    "frame-ancestors 'none'",
    "form-action 'self'",
    "base-uri 'self'",
  ]

  return directives.join('; ')
}

/**
 * Apply security headers to a response
 */
export function applySecurityHeaders(response: NextResponse): NextResponse {
  // Content-Security-Policy
  response.headers.set('Content-Security-Policy', getCSPDirectives())

  // Prevent MIME type sniffing
  response.headers.set('X-Content-Type-Options', 'nosniff')

  // Clickjacking protection
  response.headers.set('X-Frame-Options', 'DENY')

  // XSS protection (legacy, but still good to have)
  response.headers.set('X-XSS-Protection', '1; mode=block')

  // Referrer policy
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')

  return response
}

/**
 * CORS configuration for API routes
 *
 * Rules:
 * - Default to same-origin (no CORS headers needed)
 * - Never use Access-Control-Allow-Origin: * on authenticated routes
 * - Explicit browser origins only when required
 */
export interface CorsOptions {
  allowOrigin?: string | string[]
  allowMethods?: string[]
  allowHeaders?: string[]
  exposeHeaders?: string[]
  maxAge?: number
  credentials?: boolean
}

const DEFAULT_CORS_OPTIONS: CorsOptions = {
  allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowHeaders: ['Content-Type', 'Authorization'],
  maxAge: 86400, // 24 hours
}

/**
 * Apply CORS headers for API routes
 *
 * @param request - The incoming request
 * @param response - The response to modify
 * @param options - CORS configuration options
 * @param isAuthenticated - Whether the route requires authentication
 */
export function applyCorsHeaders(request: NextRequest, response: NextResponse, options: CorsOptions = {}, isAuthenticated = false): NextResponse {
  const origin = request.headers.get('origin')

  // No CORS needed for same-origin requests
  if (!origin) {
    return response
  }

  const opts = { ...DEFAULT_CORS_OPTIONS, ...options }

  // Determine if origin is allowed
  let allowedOrigin: string | null = null

  if (opts.allowOrigin) {
    if (opts.allowOrigin === '*') {
      // Never allow * for authenticated routes
      if (isAuthenticated) {
        console.warn('CORS: Refusing to use wildcard origin for authenticated route')
        return response
      }
      allowedOrigin = '*'
    } else if (Array.isArray(opts.allowOrigin)) {
      if (opts.allowOrigin.includes(origin)) {
        allowedOrigin = origin
      }
    } else if (opts.allowOrigin === origin) {
      allowedOrigin = origin
    }
  }

  // Default same-origin behavior - only allow if same origin
  if (!allowedOrigin) {
    const appOrigin = process.env.NEXT_PUBLIC_SITE_URL
    if (appOrigin && origin === appOrigin) {
      allowedOrigin = origin
    }
  }

  if (!allowedOrigin) {
    return response
  }

  // Set CORS headers
  response.headers.set('Access-Control-Allow-Origin', allowedOrigin)

  if (allowedOrigin !== '*') {
    response.headers.set('Vary', 'Origin')
  }

  if (opts.allowMethods) {
    response.headers.set('Access-Control-Allow-Methods', opts.allowMethods.join(', '))
  }

  if (opts.allowHeaders) {
    response.headers.set('Access-Control-Allow-Headers', opts.allowHeaders.join(', '))
  }

  if (opts.exposeHeaders) {
    response.headers.set('Access-Control-Expose-Headers', opts.exposeHeaders.join(', '))
  }

  if (opts.maxAge) {
    response.headers.set('Access-Control-Max-Age', opts.maxAge.toString())
  }

  if (opts.credentials) {
    response.headers.set('Access-Control-Allow-Credentials', 'true')
  }

  return response
}

/**
 * Handle CORS preflight OPTIONS request
 */
export function handleCorsPreflightRequest(request: NextRequest, options: CorsOptions = {}): NextResponse | null {
  if (request.method !== 'OPTIONS') {
    return null
  }

  const response = new NextResponse(null, { status: 204 })
  return applyCorsHeaders(request, response, options, false)
}
