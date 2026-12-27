import { isPersonal, libraryOwnerId } from '@/lib/personal'
import { createHmac, timingSafeEqual } from 'crypto'
import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { db } from '@/lib/db/client'
import { env, isTestAuthBypassEnabled } from '@/lib/env'
import { materializeUser, InviteOnlyError, type User } from './materialize-user'
import { hashShareToken } from '@/lib/services/sharing-service'
import type { ApiKeyScope } from '@/lib/dto/types'

export class AuthenticationError extends Error {
  public readonly statusCode: number

  constructor(message: string, statusCode: number = 401) {
    super(message)
    this.name = 'AuthenticationError'
    this.statusCode = statusCode
  }
}

export class NotFoundError extends Error {
  public readonly statusCode: number = 404

  constructor(message: string = 'Not found') {
    super(message)
    this.name = 'NotFoundError'
  }
}

export class InsufficientScopeError extends Error {
  public readonly statusCode: number = 403
  public readonly requiredScope: ApiKeyScope

  constructor(requiredScope: ApiKeyScope) {
    super(`Insufficient scope: requires ${requiredScope}`)
    this.name = 'InsufficientScopeError'
    this.requiredScope = requiredScope
  }
}

export type ApiKeyAuthContext = {
  user: User
  apiKeyId: string
  scopes: ApiKeyScope[]
}

/**
 * Cached session user fetch - dedupes calls within the same request.
 * Used by generateMetadata + page component to avoid duplicate Supabase calls.
 */
const getSessionUserCached = cache(async (): Promise<User> => {
  if (isPersonal) {
    const owner = await db.user.findUnique({ where: { id: libraryOwnerId } })
    if (owner) return owner
    return db.user.upsert({
      where: { id: libraryOwnerId },
      create: { id: libraryOwnerId, email: 'library@localhost.invalid' },
      update: { email: 'library@localhost.invalid' },
    })
  }
  // Check for test auth bypass first
  if (isTestAuthBypassEnabled()) {
    const testUserId = env.TEST_USER_ID
    if (testUserId) {
      const user = await db.user.findUnique({ where: { id: testUserId } })
      if (user) {
        return user
      }
      throw new AuthenticationError(`Test user ${testUserId} not found in database`)
    }
  }

  const supabase = await createClient()
  const {
    data: { user: supabaseUser },
    error,
  } = await supabase.auth.getUser()

  if (error || !supabaseUser) {
    throw new AuthenticationError('Not authenticated')
  }

  try {
    // Materialize user (creates if first time, validates invite-only gate)
    const user = await materializeUser(supabaseUser)
    return user
  } catch (err) {
    if (err instanceof InviteOnlyError) {
      // Sign out the user since they're not allowed
      await supabase.auth.signOut()
      throw new AuthenticationError('Your email is not on the invite list', 403)
    }
    throw err
  }
})

export async function requireSessionUser(): Promise<User> {
  return getSessionUserCached()
}

export async function getOptionalSessionUser(): Promise<User | null> {
  try {
    return await getSessionUserCached()
  } catch (err) {
    if (err instanceof AuthenticationError) {
      return null
    }
    throw err
  }
}

export async function getCurrentSession() {
  if (isPersonal) return { user: await requireSessionUser() }
  // Check for test auth bypass first
  if (isTestAuthBypassEnabled()) {
    const testUserId = env.TEST_USER_ID
    if (testUserId) {
      const user = await db.user.findUnique({ where: { id: testUserId } })
      if (user) {
        return {
          user: {
            id: user.id,
            email: user.email,
          },
        }
      }
    }
    return null
  }

  const supabase = await createClient()
  const {
    data: { session },
  } = await supabase.auth.getSession()

  return session
}

function hashApiKey(key: string): string {
  const pepper = env.API_KEY_PEPPER
  if (!pepper) {
    throw new Error('API_KEY_PEPPER environment variable is required')
  }
  return createHmac('sha256', pepper).update(key).digest('hex')
}

function constantTimeCompare(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  const bufA = Buffer.from(a, 'hex')
  const bufB = Buffer.from(b, 'hex')
  return timingSafeEqual(bufA, bufB)
}

/**
 * Authenticate via API key and return full scoped auth context.
 * Used for routes that need to check scopes.
 */
export async function requireApiKeyAuth(request: Request): Promise<ApiKeyAuthContext> {
  const authHeader = request.headers.get('authorization')

  if (!authHeader) {
    throw new AuthenticationError('Missing Authorization header')
  }

  if (!authHeader.startsWith('Bearer ')) {
    throw new AuthenticationError('Invalid Authorization header format')
  }

  const apiKey = authHeader.slice(7).trim()
  if (!apiKey || !apiKey.startsWith('bwk_')) {
    throw new AuthenticationError('Invalid API key format')
  }

  const keyPrefix = apiKey.slice(0, 12)

  const candidates = await db.apiKey.findMany({
    where: {
      key_prefix: keyPrefix,
      revoked_at: null,
    },
    include: { user: true },
  })

  const computedHash = hashApiKey(apiKey)
  for (const candidate of candidates) {
    if (constantTimeCompare(computedHash, candidate.key_hash)) {
      // Fire-and-forget: don't block auth on last_used_at update
      db.apiKey.update({
        where: { id: candidate.id },
        data: { last_used_at: new Date() },
      }).catch(() => {
        // Silently ignore - telemetry, not critical path
      })
      return {
        user: candidate.user,
        apiKeyId: candidate.id,
        scopes: candidate.scopes as ApiKeyScope[],
      }
    }
  }

  throw new AuthenticationError('Invalid API key')
}

/**
 * Check if the API key auth context has the required scope.
 * Throws InsufficientScopeError (403) if scope is missing.
 */
function requireApiKeyScope(auth: ApiKeyAuthContext, scope: ApiKeyScope): void {
  if (!auth.scopes.includes(scope)) {
    throw new InsufficientScopeError(scope)
  }
}

// ============================================================================
// Unified Auth Helper
// ============================================================================

export type RequireAuthOptions = {
  /** Required scope for API key access. If omitted, any valid API key is accepted. */
  scope?: ApiKeyScope
  /** Block API keys entirely (for permanent delete, key management, etc.) */
  sessionOnly?: boolean
}

export type AuthResult = {
  user: User
  /** Present only for API key auth */
  apiKeyAuth?: ApiKeyAuthContext
}

/**
 * Unified auth helper for Route Handlers.
 *
 * - sessionOnly routes: use session/cookie auth, reject API keys
 * - All other routes: try API key first, fall back to session auth
 *
 * @throws AuthenticationError (401) if not authenticated
 * @throws InsufficientScopeError (403) if API key lacks required scope
 * @throws AuthenticationError (403) if sessionOnly and API key is used
 *
 * Usage:
 *   const { user } = await requireAuth(request, { scope: 'boards:write' })
 *   const { user } = await requireAuth(request, { sessionOnly: true })
 */
export async function requireAuth(
  request: Request,
  options?: RequireAuthOptions
): Promise<AuthResult> {
  const { scope, sessionOnly } = options ?? {}

  const authHeader = request.headers.get('authorization')
  const hasApiKeyHeader = authHeader?.startsWith('Bearer ')

  // sessionOnly routes: reject API keys, require session auth (cookies)
  if (sessionOnly) {
    if (hasApiKeyHeader) {
      throw new AuthenticationError('This operation requires session authentication', 403)
    }
    const sessionUser = await requireSessionUser()
    return { user: sessionUser }
  }

  // API key auth if Bearer header present
  if (hasApiKeyHeader) {
    const apiKeyAuth = await requireApiKeyAuth(request)

    if (scope) {
      requireApiKeyScope(apiKeyAuth, scope)
    }

    return { user: apiKeyAuth.user, apiKeyAuth }
  }

  // Fall back to session auth for browser clients
  const sessionUser = await requireSessionUser()
  return { user: sessionUser }
}

/**
 * Optional auth for PUBLIC Route Handlers.
 *
 * - No Authorization header → falls back to session auth (browser); null if not logged in
 * - Valid bearer key → authenticated result with API key context
 * - Invalid/malformed bearer key → throws 401 (never downgraded to anonymous)
 * - Valid key but insufficient scope → throws 403
 */
export async function getOptionalAuth(
  request: Request,
  options?: RequireAuthOptions
): Promise<AuthResult | null> {
  const { scope } = options ?? {}

  const authHeader = request.headers.get('authorization')

  // No Authorization header → try session auth (browser clients), fall through to null if not logged in
  if (!authHeader) {
    const sessionUser = await getOptionalSessionUser()
    return sessionUser ? { user: sessionUser } : null
  }

  // Authorization header present but not Bearer = hard 401 (never downgrade to anonymous)
  if (!authHeader.startsWith('Bearer ')) {
    throw new AuthenticationError('Invalid Authorization header format')
  }

  // Bearer header present — validate (invalid = hard 401, never downgraded to anonymous)
  const apiKeyAuth = await requireApiKeyAuth(request)

  if (scope) {
    requireApiKeyScope(apiKeyAuth, scope)
  }

  return { user: apiKeyAuth.user, apiKeyAuth }
}

type BoardAccessOptions = {
  userId?: string
  shareToken?: string
  /** Pre-fetched board to avoid duplicate DB query */
  preFetchedBoard?: BoardWithVisibility | null
}

type BoardWithVisibility = {
  id: string
  owner_id: string
  name: string
  description: string | null
  visibility: string
  deleted_at: Date | null
  created_at: Date
  updated_at: Date
}

/**
 * Internal cached board access check.
 * Cache key is based on boardId + userId + shareToken.
 * Always fetches the board itself to validate against the latest data.
 */
const requireBoardAccessCached = cache(async (
  boardId: string,
  userId: string | undefined,
  shareToken: string | undefined
): Promise<BoardWithVisibility> => {
  return checkBoardAccess(
    await db.board.findUnique({ where: { id: boardId } }),
    boardId,
    userId,
    shareToken
  )
})

/**
 * Validates access against a (possibly pre-fetched) board record.
 */
async function checkBoardAccess(
  board: BoardWithVisibility | null,
  boardId: string,
  userId: string | undefined,
  shareToken: string | undefined
): Promise<BoardWithVisibility> {
  if (!board || board.deleted_at) {
    throw new NotFoundError()
  }

  if (userId && board.owner_id === userId) {
    return board
  }

  if (isPersonal) throw new NotFoundError()

  if (board.visibility === 'public') {
    return board
  }

  if (board.visibility === 'private' && userId) {
    const viewer = await db.boardViewer.findUnique({
      where: {
        board_id_user_id: {
          board_id: boardId,
          user_id: userId,
        },
      },
    })
    if (viewer) {
      return board
    }
  }

  if (board.visibility === 'link_shared' && shareToken) {
    const tokenPrefix = shareToken.slice(0, 12)
    const candidates = await db.boardShareLink.findMany({
      where: {
        board_id: boardId,
        token_prefix: tokenPrefix,
        revoked_at: null,
      },
    })

    const computedHash = hashShareToken(shareToken)
    for (const candidate of candidates) {
      if (constantTimeCompare(computedHash, candidate.token_hash)) {
        return board
      }
    }
  }

  throw new NotFoundError()
}

export async function requireBoardAccess(
  boardId: string,
  options?: BoardAccessOptions
): Promise<BoardWithVisibility> {
  const { userId, shareToken, preFetchedBoard } = options ?? {}
  
  // If we have a pre-fetched board, use it directly to avoid duplicate DB query
  if (preFetchedBoard !== undefined) {
    return checkBoardAccess(preFetchedBoard, boardId, userId, shareToken)
  }
  
  return requireBoardAccessCached(boardId, userId, shareToken)
}

type TileAccessResult = {
  tile: {
    id: string
    owner_id: string
    source_url: string | null
    product_url?: string | null
    title: string | null
    caption: string | null
    notes: string | null
    metadata: unknown
    visibility: string
    deleted_at: Date | null
    purge_pending: boolean
    created_at: Date
    updated_at: Date
    cover_media_id: string | null
    cover_media: {
      asset: {
        id: string
        width: number
        height: number
        bytes_display: bigint | null
        image_sizes: unknown
        signed_urls: unknown
        signed_urls_expire_at: Date | null
      }
    } | null
  }
  accessibleBoards: BoardWithVisibility[]
}

async function filterAccessibleBoardsForNonOwner(
  boardTiles: Array<{ board: BoardWithVisibility }>,
  userId?: string
): Promise<BoardWithVisibility[]> {
  const accessibleBoards: BoardWithVisibility[] = []
  const privateBoardIds: string[] = []

  for (const bt of boardTiles) {
    const board = bt.board
    if (board.deleted_at) continue

    if (board.visibility === 'public') {
      accessibleBoards.push(board)
    } else if (board.visibility === 'private' && userId) {
      privateBoardIds.push(board.id)
    }
  }

  if (privateBoardIds.length > 0 && userId) {
    const viewerRecords = await db.boardViewer.findMany({
      where: {
        user_id: userId,
        board_id: { in: privateBoardIds },
      },
      select: { board_id: true },
    })
    const viewableBoardIds = new Set(viewerRecords.map(v => v.board_id))

    for (const bt of boardTiles) {
      const board = bt.board
      if (!board.deleted_at && viewableBoardIds.has(board.id)) {
        accessibleBoards.push(board)
      }
    }
  }

  return accessibleBoards
}

export async function requireTileAccess(
  tileId: string,
  userId?: string
): Promise<TileAccessResult> {
  const tile = await db.tile.findUnique({
    where: { id: tileId },
    include: {
      cover_media: { include: { asset: true } },
      board_tiles: {
        include: {
          board: true,
        },
      },
    },
  })

  if (!tile || tile.deleted_at) {
    throw new NotFoundError()
  }

  // Owner has full access
  if (userId && tile.owner_id === userId) {
    const accessibleBoards = tile.board_tiles
      .map((bt: { board: BoardWithVisibility }) => bt.board)
      .filter((b: BoardWithVisibility) => !b.deleted_at)
    return { tile, accessibleBoards }
  }

  if (isPersonal) throw new NotFoundError()

  // Check tile-level visibility first (only 'public' grants anonymous access)
  if (tile.visibility === 'public') {
    const accessibleBoards = await filterAccessibleBoardsForNonOwner(tile.board_tiles, userId)
    return { tile, accessibleBoards }
  }

  // Check board-level access
  const accessibleBoards = await filterAccessibleBoardsForNonOwner(tile.board_tiles, userId)

  if (accessibleBoards.length === 0) {
    throw new NotFoundError()
  }

  return { tile, accessibleBoards }
}
