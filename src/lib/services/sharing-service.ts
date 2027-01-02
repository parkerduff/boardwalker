import { isPersonal, sharingEnabled } from '@/lib/personal'
/**
 * Sharing Service
 *
 * Service-layer functions for share links and viewer management.
 * Handles share token generation, verification, and board viewer invites.
 */

import { randomBytes, createHmac, timingSafeEqual } from 'crypto'
import { cache } from 'react'
import { db } from '@/lib/db/client'
import { env } from '@/lib/env'
import { personalAccount, personalPeople } from '@/lib/auth/personal-user'

export class SharingServiceError extends Error {
  constructor(
    message: string,
    public code: string,
    public statusCode: number = 400
  ) {
    super(message)
    this.name = 'SharingServiceError'
  }
}

// ============================================================================
// Share Link Types
// ============================================================================

export interface ShareLinkModel {
  id: string
  board_id: string
  owner_id: string
  name: string | null
  token_prefix: string
  token_hash: string
  created_at: Date
  revoked_at: Date | null
}

export interface ShareLinkCreatedResult extends ShareLinkModel {
  raw_token: string
}

export interface BoardViewerModel {
  board_id: string
  user_id: string
  invited_by: string
  invited_at: Date
  can_add: boolean
  viewer: {
    id: string
    email: string
    username: string | null
  }
}

// ============================================================================
// Token Utilities
// ============================================================================

const SHARE_TOKEN_PREFIX = 'bws_'
const TOKEN_BYTES = 24 // 24 bytes = 32 chars in base64url

function generateShareToken(): { raw: string; prefix: string; hash: string } {
  const randomPart = randomBytes(TOKEN_BYTES).toString('base64url')
  const raw = `${SHARE_TOKEN_PREFIX}${randomPart}`
  const prefix = raw.slice(0, 12)
  const hash = hashShareToken(raw)
  return { raw, prefix, hash }
}

/**
 * Hash a share token with the configured pepper.
 *
 * Exported so the auth layer (`requireBoardAccess`) can verify tokens
 * against `BoardShareLink.token_hash` without duplicating the hashing
 * logic — the canonical implementation lives here next to token issuance.
 */
export function hashShareToken(token: string): string {
  // A private library has no pepper to lose in a restore. Tokens are 192 random
  // bits, so their hashes cannot be guessed either way.
  const pepper = env.SHARE_TOKEN_PEPPER || (isPersonal ? 'boardwalker' : '')
  if (!pepper) {
    throw new Error('SHARE_TOKEN_PEPPER environment variable is required')
  }
  return createHmac('sha256', pepper).update(token).digest('hex')
}

function constantTimeCompare(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  const bufA = Buffer.from(a, 'hex')
  const bufB = Buffer.from(b, 'hex')
  return timingSafeEqual(bufA, bufB)
}

// ============================================================================
// Share Link Functions
// ============================================================================

const MAX_SHARE_LINK_NAME_LENGTH = 100

export async function createShareLink(
  boardId: string,
  userId: string,
  name?: string
): Promise<ShareLinkCreatedResult> {
  // Validate name length (DB column is VarChar(100))
  if (name && name.length > MAX_SHARE_LINK_NAME_LENGTH) {
    throw new SharingServiceError(
      `Share link name must be ${MAX_SHARE_LINK_NAME_LENGTH} characters or less`,
      'NAME_TOO_LONG',
      400
    )
  }

  if (!sharingEnabled) throw new SharingServiceError('Board not found', 'NOT_FOUND', 404)

  // Verify board exists, not deleted, and owned by user
  const board = await db.board.findUnique({
    where: { id: boardId },
  })

  if (!board || board.deleted_at) {
    throw new SharingServiceError('Board not found', 'NOT_FOUND', 404)
  }

  if (board.owner_id !== userId) {
    throw new SharingServiceError('Board not found', 'NOT_FOUND', 404)
  }

  // Board must be link_shared visibility
  if (board.visibility !== 'link_shared') {
    throw new SharingServiceError(
      'Share links can only be created for link_shared boards',
      'INVALID_VISIBILITY',
      400
    )
  }

  const { raw, prefix, hash } = generateShareToken()

  const shareLink = await db.boardShareLink.create({
    data: {
      board_id: boardId,
      owner_id: userId,
      name: name?.trim() || null,
      token_prefix: prefix,
      token_hash: hash,
    },
  })

  return {
    ...shareLink,
    raw_token: raw,
  }
}

export async function listShareLinks(
  boardId: string,
  userId: string,
  options?: { includeRevoked?: boolean }
): Promise<ShareLinkModel[]> {
  if (!sharingEnabled) throw new SharingServiceError('Board not found', 'NOT_FOUND', 404)

  // Verify board exists, not deleted, and owned by user
  const board = await db.board.findUnique({
    where: { id: boardId },
  })

  if (!board || board.deleted_at) {
    throw new SharingServiceError('Board not found', 'NOT_FOUND', 404)
  }

  if (board.owner_id !== userId) {
    throw new SharingServiceError('Board not found', 'NOT_FOUND', 404)
  }

  const shareLinks = await db.boardShareLink.findMany({
    where: {
      board_id: boardId,
      ...(options?.includeRevoked ? {} : { revoked_at: null }),
    },
    orderBy: { created_at: 'desc' },
  })

  return shareLinks
}

export async function revokeShareLink(
  boardId: string,
  linkId: string,
  userId: string
): Promise<ShareLinkModel> {
  if (!sharingEnabled) throw new SharingServiceError('Board not found', 'NOT_FOUND', 404)

  // Verify board exists, not deleted, and owned by user
  const board = await db.board.findUnique({
    where: { id: boardId },
  })

  if (!board || board.deleted_at) {
    throw new SharingServiceError('Board not found', 'NOT_FOUND', 404)
  }

  if (board.owner_id !== userId) {
    throw new SharingServiceError('Board not found', 'NOT_FOUND', 404)
  }

  // Find the share link
  const shareLink = await db.boardShareLink.findUnique({
    where: { id: linkId },
  })

  if (!shareLink || shareLink.board_id !== boardId) {
    throw new SharingServiceError('Share link not found', 'LINK_NOT_FOUND', 404)
  }

  if (shareLink.revoked_at) {
    throw new SharingServiceError('Share link is already revoked', 'ALREADY_REVOKED', 400)
  }

  const revoked = await db.boardShareLink.update({
    where: { id: linkId },
    data: { revoked_at: new Date() },
  })

  return revoked
}

export const getBoardByShareToken = cache(async (
  token: string
): Promise<{
  board: {
    id: string
    owner_id: string
    name: string
    description: string | null
    visibility: string
    deleted_at: Date | null
    created_at: Date
    updated_at: Date
    owner: { id: string; username: string | null; email: string }
  }
} | null> => {
  if (!sharingEnabled || !token.startsWith(SHARE_TOKEN_PREFIX)) {
    return null
  }

  const tokenPrefix = token.slice(0, 12)

  // Find candidate share links by prefix
  const candidates = await db.boardShareLink.findMany({
    where: {
      token_prefix: tokenPrefix,
      revoked_at: null,
    },
    include: {
      board: {
        include: {
          owner: {
            select: {
              id: true,
              username: true,
              email: true,
            },
          },
        },
      },
    },
  })

  // Verify token hash using constant-time comparison
  const computedHash = hashShareToken(token)
  for (const candidate of candidates) {
    if (constantTimeCompare(computedHash, candidate.token_hash)) {
      const board = candidate.board

      // Additional checks: board must be link_shared and not deleted
      if (board.visibility !== 'link_shared' || board.deleted_at) {
        return null
      }

      return { board }
    }
  }

  return null
})

// ============================================================================
// Viewer Functions
// ============================================================================

export async function listBoardViewers(
  boardId: string,
  userId: string
): Promise<BoardViewerModel[]> {
  if (!sharingEnabled) throw new SharingServiceError('Board not found', 'NOT_FOUND', 404)

  // Verify board exists, not deleted, and owned by user
  const board = await db.board.findUnique({
    where: { id: boardId },
  })

  if (!board || board.deleted_at) {
    throw new SharingServiceError('Board not found', 'NOT_FOUND', 404)
  }

  if (board.owner_id !== userId) {
    throw new SharingServiceError('Board not found', 'NOT_FOUND', 404)
  }

  const viewers = await db.boardViewer.findMany({
    where: { board_id: boardId },
    include: {
      viewer: {
        select: {
          id: true,
          email: true,
          username: true,
        },
      },
    },
    orderBy: { invited_at: 'desc' },
  })

  return viewers.map((v: {
    board_id: string
    user_id: string
    invited_by: string
    invited_at: Date
    can_add: boolean
    viewer: { id: string; email: string; username: string | null }
  }) => ({
    board_id: v.board_id,
    user_id: v.user_id,
    invited_by: v.invited_by,
    invited_at: v.invited_at,
    can_add: v.can_add,
    viewer: v.viewer,
  }))
}

export async function inviteViewer(
  boardId: string,
  ownerId: string,
  identifier: string,
  canAdd = false
): Promise<BoardViewerModel> {
  if (!sharingEnabled) throw new SharingServiceError('Board not found', 'NOT_FOUND', 404)

  // Verify board exists, not deleted, and owned by user
  const board = await db.board.findUnique({
    where: { id: boardId },
  })

  if (!board || board.deleted_at) {
    throw new SharingServiceError('Board not found', 'NOT_FOUND', 404)
  }

  if (board.owner_id !== ownerId) {
    throw new SharingServiceError('Board not found', 'NOT_FOUND', 404)
  }

  // Public and link-only boards already say who can look. Adding is separate.
  if (board.visibility !== 'private' && !canAdd) {
    throw new SharingServiceError(
      'Viewer invites are only allowed for private boards',
      'INVALID_VISIBILITY',
      400
    )
  }

  // Normalize identifier and find user
  const normalizedIdentifier = identifier.trim().toLowerCase()

  // Try to find by email first, then by username
  let targetUser = await db.user.findUnique({
    where: { email: normalizedIdentifier },
    select: { id: true, email: true, username: true },
  })

  if (!targetUser && !normalizedIdentifier.includes('@', 1)) {
    const matches = await db.user.findMany({
      where: { username: { equals: normalizedIdentifier.replace(/^@/, ''), mode: 'insensitive' } },
      select: { id: true, email: true, username: true },
      take: 2,
    })
    if (matches.length > 1) {
      throw new SharingServiceError('Multiple accounts match. Use an email address.', 'AMBIGUOUS_USERNAME')
    }
    targetUser = matches[0]
  }

  // Someone on the private list can be chosen before they first open the app.
  if (!targetUser && personalPeople()?.includes(normalizedIdentifier)) {
    targetUser = await personalAccount(normalizedIdentifier)
  }

  if (!targetUser) {
    throw new SharingServiceError(
      'No user found with that email or username',
      'USER_NOT_FOUND',
      400
    )
  }

  // Cannot invite yourself
  if (targetUser.id === ownerId) {
    throw new SharingServiceError('Cannot invite yourself', 'CANNOT_INVITE_SELF', 400)
  }

  // Check if already a viewer
  const existing = await db.boardViewer.findUnique({
    where: {
      board_id_user_id: {
        board_id: boardId,
        user_id: targetUser.id,
      },
    },
  })

  if (existing) {
    throw new SharingServiceError('User is already a viewer', 'ALREADY_VIEWER', 409)
  }

  const viewer = await db.boardViewer.create({
    data: {
      board_id: boardId,
      user_id: targetUser.id,
      invited_by: ownerId,
      can_add: canAdd,
    },
    include: {
      viewer: {
        select: {
          id: true,
          email: true,
          username: true,
        },
      },
    },
  })

  return {
    board_id: viewer.board_id,
    user_id: viewer.user_id,
    invited_by: viewer.invited_by,
    invited_at: viewer.invited_at,
    can_add: viewer.can_add,
    viewer: viewer.viewer,
  }
}

export async function setViewerCanAdd(
  boardId: string,
  viewerUserId: string,
  ownerId: string,
  canAdd: boolean
): Promise<void> {
  const { count } = await db.boardViewer.updateMany({
    where: {
      board_id: boardId,
      user_id: viewerUserId,
      board: { owner_id: ownerId, deleted_at: null },
    },
    data: { can_add: canAdd },
  })
  if (!count) throw new SharingServiceError('Viewer not found', 'VIEWER_NOT_FOUND', 404)
}

export async function revokeViewer(
  boardId: string,
  viewerUserId: string,
  ownerId: string
): Promise<void> {
  if (!sharingEnabled) throw new SharingServiceError('Board not found', 'NOT_FOUND', 404)

  // Verify board exists, not deleted, and owned by user
  const board = await db.board.findUnique({
    where: { id: boardId },
  })

  if (!board || board.deleted_at) {
    throw new SharingServiceError('Board not found', 'NOT_FOUND', 404)
  }

  if (board.owner_id !== ownerId) {
    throw new SharingServiceError('Board not found', 'NOT_FOUND', 404)
  }

  // Find the viewer
  const viewer = await db.boardViewer.findUnique({
    where: {
      board_id_user_id: {
        board_id: boardId,
        user_id: viewerUserId,
      },
    },
  })

  if (!viewer) {
    throw new SharingServiceError('Viewer not found', 'VIEWER_NOT_FOUND', 404)
  }

  await db.boardViewer.delete({
    where: {
      board_id_user_id: {
        board_id: boardId,
        user_id: viewerUserId,
      },
    },
  })
}
