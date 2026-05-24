/**
 * Simple In-Memory Rate Limiter
 *
 * Token-bucket-style rate limiting for Route Handlers.
 *
 * NOTE: This is in-process only. It does NOT survive server restarts and does
 * NOT coordinate across multiple instances. For production with horizontal
 * scaling, replace this with Upstash Ratelimit / Redis-backed equivalent.
 */

import { NextResponse } from 'next/server'

interface Bucket {
  count: number
  resetAt: number
}

const buckets = new Map<string, Bucket>()

// Periodically prune expired buckets to avoid unbounded memory growth.
const PRUNE_INTERVAL_MS = 60_000
let lastPrune = Date.now()

function pruneIfNeeded(now: number) {
  if (now - lastPrune < PRUNE_INTERVAL_MS) return
  lastPrune = now
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt < now) buckets.delete(key)
  }
}

export interface RateLimitOptions {
  /** Unique key (e.g., user id or IP) */
  key: string
  /** Max requests per window */
  limit: number
  /** Window length in milliseconds */
  windowMs: number
}

export interface RateLimitResult {
  allowed: boolean
  remaining: number
  resetAt: number
  retryAfterSeconds: number
}

/**
 * Check whether a request should be allowed under the configured limit.
 * Mutates internal state — call once per request.
 */
export function checkRateLimit(options: RateLimitOptions): RateLimitResult {
  const now = Date.now()
  pruneIfNeeded(now)

  const bucket = buckets.get(options.key)

  if (!bucket || bucket.resetAt < now) {
    // New window
    buckets.set(options.key, { count: 1, resetAt: now + options.windowMs })
    return {
      allowed: true,
      remaining: options.limit - 1,
      resetAt: now + options.windowMs,
      retryAfterSeconds: 0,
    }
  }

  if (bucket.count >= options.limit) {
    return {
      allowed: false,
      remaining: 0,
      resetAt: bucket.resetAt,
      retryAfterSeconds: Math.ceil((bucket.resetAt - now) / 1000),
    }
  }

  bucket.count += 1
  return {
    allowed: true,
    remaining: options.limit - bucket.count,
    resetAt: bucket.resetAt,
    retryAfterSeconds: 0,
  }
}

/**
 * Build a 429 response with standard rate-limit headers.
 */
export function rateLimitResponse(result: RateLimitResult): NextResponse {
  return NextResponse.json(
    { error: { code: 'rate_limited', message: 'Too many requests' } },
    {
      status: 429,
      headers: {
        'Retry-After': String(result.retryAfterSeconds),
        'X-RateLimit-Remaining': '0',
        'X-RateLimit-Reset': String(Math.ceil(result.resetAt / 1000)),
      },
    }
  )
}

/**
 * Resolve a rate-limit key for a request: prefer userId, fall back to IP.
 * IP is read from x-forwarded-for / x-real-ip (Vercel/Cloudflare set these).
 *
 * If no IP is available (local dev, non-proxied deployment, malformed
 * proxy headers), every anonymous request would otherwise land in a single
 * shared `ip:unknown` bucket — a trivial DoS surface. To keep the limiter
 * useful in that case we tighten the bucket per-route so a flood on one
 * route can't exhaust the limit for all anonymous traffic.
 */
export function getRateLimitKey(request: Request, userId?: string): string {
  if (userId) return `user:${userId}`
  const fwd = request.headers.get('x-forwarded-for')
  const ip = fwd?.split(',')[0]?.trim() || request.headers.get('x-real-ip')
  if (ip) return `ip:${ip}`

  // Fallback: partition by path so different routes don't share the same
  // anonymous bucket. Not a real rate-limit, but better than one global
  // bucket for every header-less anonymous request.
  let path = 'unknown'
  try {
    path = new URL(request.url).pathname
  } catch {
    // Use literal 'unknown' if URL is malformed
  }
  return `anon:${path}`
}
