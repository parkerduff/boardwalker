/**
 * API Key Service
 *
 * Handles API key creation, listing, and revocation.
 * Keys are hashed with HMAC-SHA256 before storage.
 */

import { randomBytes, createHmac } from 'crypto'
import { db } from '@/lib/db/client'
import { env } from '@/lib/env'
import type { ApiKeyListItemDto, ApiKeyCreatedDto, ApiKeyScope } from '@/lib/dto/types'
import { DEFAULT_API_KEY_SCOPES } from '@/lib/dto/types'

type ApiKeyModel = Awaited<ReturnType<typeof db.apiKey.findFirst>> & {}

const KEY_PREFIX = 'bwk_'
const KEY_RANDOM_BYTES = 32 // 32 bytes = 256 bits of entropy

export class ApiKeyError extends Error {
  constructor(
    message: string,
    public code: 'NOT_FOUND' | 'ALREADY_REVOKED' | 'VALIDATION_ERROR' | 'INVALID_SCOPE'
  ) {
    super(message)
    this.name = 'ApiKeyError'
  }
}

const VALID_SCOPES: Set<ApiKeyScope> = new Set([
  'boards:read',
  'boards:write',
  'boards:delete',
  'tiles:read',
  'tiles:write',
  'tiles:delete',
  'search:read',
])

function validateScopes(scopes: string[]): ApiKeyScope[] {
  const validated: ApiKeyScope[] = []
  for (const scope of scopes) {
    if (!VALID_SCOPES.has(scope as ApiKeyScope)) {
      throw new ApiKeyError(`Invalid scope: ${scope}`, 'INVALID_SCOPE')
    }
    validated.push(scope as ApiKeyScope)
  }
  return validated
}

function generateRawKey(): string {
  const randomPart = randomBytes(KEY_RANDOM_BYTES).toString('base64url')
  return `${KEY_PREFIX}${randomPart}`
}

function hashKey(key: string): string {
  const pepper = env.API_KEY_PEPPER
  if (!pepper) {
    throw new Error('API_KEY_PEPPER environment variable is required')
  }
  return createHmac('sha256', pepper).update(key).digest('hex')
}

function extractPrefix(key: string): string {
  // key_prefix is first 12 chars (4 for 'bwk_' + 8 from the random part)
  return key.slice(0, 12)
}

/**
 * Create a new API key for a user.
 * The raw key is returned only once at creation time.
 * Scopes default to safe integration scopes if not specified.
 */
export async function createApiKey(
  userId: string,
  name: string,
  scopes?: ApiKeyScope[]
): Promise<ApiKeyCreatedDto> {
  const trimmedName = name.trim()
  if (!trimmedName) {
    throw new ApiKeyError('Key name is required', 'VALIDATION_ERROR')
  }
  if (trimmedName.length > 100) {
    throw new ApiKeyError('Key name must be 100 characters or less', 'VALIDATION_ERROR')
  }

  // Use default scopes if not specified, validate if specified
  const finalScopes = scopes ? validateScopes(scopes) : DEFAULT_API_KEY_SCOPES

  const rawKey = generateRawKey()
  const keyPrefix = extractPrefix(rawKey)
  const keyHash = hashKey(rawKey)

  const apiKey = await db.apiKey.create({
    data: {
      user_id: userId,
      key_prefix: keyPrefix,
      key_hash: keyHash,
      name: trimmedName,
      scopes: finalScopes,
    },
  })

  return {
    id: apiKey.id,
    name: apiKey.name,
    scopes: apiKey.scopes as ApiKeyScope[],
    key_prefix: apiKey.key_prefix,
    last_used_at: apiKey.last_used_at?.toISOString() ?? null,
    revoked_at: apiKey.revoked_at?.toISOString() ?? null,
    created_at: apiKey.created_at.toISOString(),
    key: rawKey, // Only returned at creation time
  }
}

/**
 * List all API keys for a user (including revoked).
 * Raw keys are never returned.
 */
export async function listApiKeys(userId: string): Promise<ApiKeyListItemDto[]> {
  const keys = await db.apiKey.findMany({
    where: { user_id: userId },
    orderBy: { created_at: 'desc' },
  })

  return keys.map((key: NonNullable<ApiKeyModel>) => ({
    id: key.id,
    name: key.name,
    scopes: key.scopes as ApiKeyScope[],
    key_prefix: key.key_prefix,
    last_used_at: key.last_used_at?.toISOString() ?? null,
    revoked_at: key.revoked_at?.toISOString() ?? null,
    created_at: key.created_at.toISOString(),
  }))
}

/**
 * List only active (non-revoked) API keys for a user.
 */
export async function listActiveApiKeys(userId: string): Promise<ApiKeyListItemDto[]> {
  const keys = await db.apiKey.findMany({
    where: {
      user_id: userId,
      revoked_at: null,
    },
    orderBy: { created_at: 'desc' },
  })

  return keys.map((key: NonNullable<ApiKeyModel>) => ({
    id: key.id,
    name: key.name,
    scopes: key.scopes as ApiKeyScope[],
    key_prefix: key.key_prefix,
    last_used_at: key.last_used_at?.toISOString() ?? null,
    revoked_at: null,
    created_at: key.created_at.toISOString(),
  }))
}

/**
 * Revoke an API key.
 * The key must belong to the user and not already be revoked.
 */
export async function revokeApiKey(userId: string, keyId: string): Promise<void> {
  const apiKey = await db.apiKey.findUnique({
    where: { id: keyId },
  })

  if (!apiKey || apiKey.user_id !== userId) {
    throw new ApiKeyError('API key not found', 'NOT_FOUND')
  }

  if (apiKey.revoked_at) {
    throw new ApiKeyError('API key already revoked', 'ALREADY_REVOKED')
  }

  await db.apiKey.update({
    where: { id: keyId },
    data: { revoked_at: new Date() },
  })
}

/**
 * Get a single API key by ID (for the owner).
 */
export async function getApiKey(
  userId: string,
  keyId: string
): Promise<ApiKeyListItemDto | null> {
  const apiKey = await db.apiKey.findUnique({
    where: { id: keyId },
  })

  if (!apiKey || apiKey.user_id !== userId) {
    return null
  }

  return {
    id: apiKey.id,
    name: apiKey.name,
    scopes: apiKey.scopes as ApiKeyScope[],
    key_prefix: apiKey.key_prefix,
    last_used_at: apiKey.last_used_at?.toISOString() ?? null,
    revoked_at: apiKey.revoked_at?.toISOString() ?? null,
    created_at: apiKey.created_at.toISOString(),
  }
}
