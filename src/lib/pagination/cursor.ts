import { createHmac, timingSafeEqual } from 'crypto'
import { env } from '@/lib/env'

const CURSOR_TTL_MS = 24 * 60 * 60 * 1000 // 24 hours

export interface CursorPayload {
  resourceType: 'board_tiles' | 'boards' | 'tiles' | 'search' | 'trash'
  resourceId?: string // e.g., boardId for board_tiles pagination
  sortKey: string // The value used for sorting (createdAt, updatedAt, etc.)
  sortKeyName: string // Name of the sort field for validation
  itemId: string // Primary key of the last item
  direction: 'next' | 'prev'
  pageSize: number
  issuedAt: number // Unix timestamp in ms
}

export interface ParsedCursor extends CursorPayload {
  isExpired: boolean
}

function getSecret(): string {
  const secret = env.CURSOR_SECRET
  if (!secret) {
    // Fail loudly in every environment. Tests and local dev should set
    // CURSOR_SECRET explicitly (the vitest configs and `.env.example`
    // already do); a hardcoded fallback would let a misconfigured prod
    // ship with a known-public signing key.
    throw new Error('CURSOR_SECRET environment variable is required for pagination')
  }
  return secret
}

function computeSignature(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64url')
}

export function signCursor(payload: CursorPayload): string {
  const secret = getSecret()
  const payloadJson = JSON.stringify(payload)
  const payloadBase64 = Buffer.from(payloadJson).toString('base64url')
  const signature = computeSignature(payloadBase64, secret)
  return `${payloadBase64}.${signature}`
}

export function parseCursor(
  cursor: string,
  expectedResourceType: CursorPayload['resourceType'],
  expectedResourceId?: string
): ParsedCursor {
  const secret = getSecret()

  const parts = cursor.split('.')
  if (parts.length !== 2) {
    throw new CursorError('INVALID_FORMAT', 'Invalid cursor format')
  }

  const [payloadBase64, providedSignature] = parts

  // Verify signature with constant-time comparison
  const expectedSignature = computeSignature(payloadBase64, secret)
  const sigBuffer1 = Buffer.from(providedSignature, 'base64url')
  const sigBuffer2 = Buffer.from(expectedSignature, 'base64url')

  if (sigBuffer1.length !== sigBuffer2.length || !timingSafeEqual(sigBuffer1, sigBuffer2)) {
    throw new CursorError('INVALID_SIGNATURE', 'Invalid cursor signature')
  }

  // Decode and parse payload
  let payload: CursorPayload
  try {
    const payloadJson = Buffer.from(payloadBase64, 'base64url').toString('utf-8')
    payload = JSON.parse(payloadJson) as CursorPayload
  } catch {
    throw new CursorError('INVALID_PAYLOAD', 'Invalid cursor payload')
  }

  // Validate required fields
  if (
    !payload.resourceType ||
    !payload.sortKey ||
    !payload.sortKeyName ||
    !payload.itemId ||
    !payload.direction ||
    !payload.pageSize ||
    !payload.issuedAt
  ) {
    throw new CursorError('MISSING_FIELDS', 'Cursor missing required fields')
  }

  // Validate resource type matches
  if (payload.resourceType !== expectedResourceType) {
    throw new CursorError(
      'RESOURCE_MISMATCH',
      `Cursor is for ${payload.resourceType}, expected ${expectedResourceType}`
    )
  }

  // Validate resource ID matches (for scoped cursors like board_tiles)
  if (expectedResourceId !== undefined && payload.resourceId !== expectedResourceId) {
    throw new CursorError(
      'RESOURCE_ID_MISMATCH',
      'Cursor cannot be replayed across different resources'
    )
  }

  // Check expiration
  const isExpired = Date.now() - payload.issuedAt > CURSOR_TTL_MS

  return {
    ...payload,
    isExpired,
  }
}

export function createNextCursor<T>(
  items: T[],
  options: {
    resourceType: CursorPayload['resourceType']
    resourceId?: string
    sortKeyName: string
    sortKeyExtractor: (item: T) => string
    itemIdExtractor: (item: T) => string
    pageSize: number
    hasMore: boolean
  }
): string | null {
  if (!options.hasMore || items.length === 0) {
    return null
  }

  const lastItem = items[items.length - 1]
  const payload: CursorPayload = {
    resourceType: options.resourceType,
    resourceId: options.resourceId,
    sortKey: options.sortKeyExtractor(lastItem),
    sortKeyName: options.sortKeyName,
    itemId: options.itemIdExtractor(lastItem),
    direction: 'next',
    pageSize: options.pageSize,
    issuedAt: Date.now(),
  }

  return signCursor(payload)
}

export class CursorError extends Error {
  constructor(
    public readonly code:
      | 'INVALID_FORMAT'
      | 'INVALID_SIGNATURE'
      | 'INVALID_PAYLOAD'
      | 'MISSING_FIELDS'
      | 'RESOURCE_MISMATCH'
      | 'RESOURCE_ID_MISMATCH'
      | 'EXPIRED',
    message: string
  ) {
    super(message)
    this.name = 'CursorError'
  }
}

export function validateCursor(
  cursor: string | undefined,
  resourceType: CursorPayload['resourceType'],
  resourceId?: string
): ParsedCursor | null {
  if (!cursor) {
    return null
  }

  const parsed = parseCursor(cursor, resourceType, resourceId)

  if (parsed.isExpired) {
    throw new CursorError('EXPIRED', 'Cursor has expired, please refresh the page')
  }

  return parsed
}
