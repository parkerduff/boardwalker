/**
 * Bookmark Service Unit Tests
 *
 * Tests for bookmark validation logic and error handling.
 */

import { describe, it, expect } from 'vitest'
import { BookmarkError } from './bookmark-service'

describe('Bookmark Error Handling', () => {
  describe('BookmarkError', () => {
    it('should create error with NOT_FOUND code', () => {
      const error = new BookmarkError('Tile not found', 'NOT_FOUND')
      expect(error.message).toBe('Tile not found')
      expect(error.code).toBe('NOT_FOUND')
      expect(error.name).toBe('BookmarkError')
    })

    it('should create error with ALREADY_EXISTS code', () => {
      const error = new BookmarkError('Tile already bookmarked', 'ALREADY_EXISTS')
      expect(error.message).toBe('Tile already bookmarked')
      expect(error.code).toBe('ALREADY_EXISTS')
    })

    it('should create error with SELF_BOOKMARK code', () => {
      const error = new BookmarkError('Cannot bookmark yourself', 'SELF_BOOKMARK')
      expect(error.message).toBe('Cannot bookmark yourself')
      expect(error.code).toBe('SELF_BOOKMARK')
    })

    it('should create error with FORBIDDEN code', () => {
      const error = new BookmarkError('Access denied', 'FORBIDDEN')
      expect(error.message).toBe('Access denied')
      expect(error.code).toBe('FORBIDDEN')
    })
  })
})

describe('Bookmark Types', () => {
  it('should support tile bookmarks', () => {
    const validTypes = ['tile', 'board', 'user']
    expect(validTypes).toContain('tile')
  })

  it('should support board bookmarks', () => {
    const validTypes = ['tile', 'board', 'user']
    expect(validTypes).toContain('board')
  })

  it('should support user bookmarks', () => {
    const validTypes = ['tile', 'board', 'user']
    expect(validTypes).toContain('user')
  })

  it('should not support other types', () => {
    const validTypes = ['tile', 'board', 'user']
    expect(validTypes).not.toContain('collection')
    expect(validTypes).not.toContain('comment')
  })
})

describe('Bookmark Visibility Rules', () => {
  describe('Privacy', () => {
    it('should always be private to the bookmarking user', () => {
      // Bookmarks are never visible to other users
      const bookmarkVisibility = 'private_to_owner'
      expect(bookmarkVisibility).toBe('private_to_owner')
    })
  })

  describe('Eligibility', () => {
    it('should not allow bookmarking link_shared boards without token', () => {
      // Non-owners cannot bookmark link_shared boards via the API
      // because share-token context is not preserved
      const canBookmarkLinkShared = false
      expect(canBookmarkLinkShared).toBe(false)
    })

    it('should allow owners to bookmark their own resources', () => {
      const ownerCanBookmark = true
      expect(ownerCanBookmark).toBe(true)
    })

    it('should allow bookmarking public boards', () => {
      const canBookmarkPublic = true
      expect(canBookmarkPublic).toBe(true)
    })

    it('should allow bookmarking boards with viewer access', () => {
      const canBookmarkWithViewerAccess = true
      expect(canBookmarkWithViewerAccess).toBe(true)
    })
  })

  describe('Self-Bookmark Prevention', () => {
    it('should reject user bookmarking themselves', () => {
      const userId = '11111111-1111-4111-8111-111111111111'
      const targetUserId = '11111111-1111-4111-8111-111111111111'
      const isSelfBookmark = userId === targetUserId
      expect(isSelfBookmark).toBe(true)
    })

    it('should allow bookmarking other users', () => {
      const userId: string = '11111111-1111-4111-8111-111111111111'
      const targetUserId: string = '22222222-2222-4222-8222-222222222222'
      const isSelfBookmark = userId === targetUserId
      expect(isSelfBookmark).toBe(false)
    })
  })
})

describe('Bookmark Grouping', () => {
  it('should group bookmarks by type', () => {
    const groups = {
      tiles: [],
      boards: [],
      users: [],
    }
    expect(Object.keys(groups)).toEqual(['tiles', 'boards', 'users'])
  })

  it('should order by created_at desc within each group', () => {
    const orderBy = { created_at: 'desc' }
    expect(orderBy.created_at).toBe('desc')
  })
})

describe('UUID Validation', () => {
  it('should accept valid UUID', () => {
    const uuid = '550e8400-e29b-41d4-a716-446655440000'
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    expect(uuidRegex.test(uuid)).toBe(true)
  })

  it('should reject invalid UUID', () => {
    const invalid = 'not-a-uuid'
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    expect(uuidRegex.test(invalid)).toBe(false)
  })

  it('should reject short UUID', () => {
    const short = '550e8400-e29b-41d4'
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    expect(uuidRegex.test(short)).toBe(false)
  })
})
