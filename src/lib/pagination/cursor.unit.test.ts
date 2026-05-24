import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  signCursor,
  parseCursor,
  createNextCursor,
  validateCursor,
  CursorError,
  type CursorPayload,
} from './cursor'

describe('Cursor Pagination', () => {
  const mockPayload: CursorPayload = {
    resourceType: 'board_tiles',
    resourceId: 'board-123',
    sortKey: '2024-01-15T10:00:00.000Z',
    sortKeyName: 'created_at',
    itemId: 'tile-456',
    direction: 'next',
    pageSize: 50,
    issuedAt: Date.now(),
  }

  describe('signCursor', () => {
    it('creates a signed cursor string', () => {
      const cursor = signCursor(mockPayload)
      expect(cursor).toBeTruthy()
      expect(cursor.split('.').length).toBe(2)
    })

    it('creates different signatures for different payloads', () => {
      const cursor1 = signCursor(mockPayload)
      const cursor2 = signCursor({ ...mockPayload, itemId: 'different-id' })
      expect(cursor1).not.toBe(cursor2)
    })

    it('creates consistent signatures for same payload', () => {
      const cursor1 = signCursor(mockPayload)
      const cursor2 = signCursor(mockPayload)
      expect(cursor1).toBe(cursor2)
    })
  })

  describe('parseCursor', () => {
    it('parses a valid cursor', () => {
      const cursor = signCursor(mockPayload)
      const parsed = parseCursor(cursor, 'board_tiles', 'board-123')

      expect(parsed.resourceType).toBe('board_tiles')
      expect(parsed.resourceId).toBe('board-123')
      expect(parsed.itemId).toBe('tile-456')
      expect(parsed.sortKey).toBe('2024-01-15T10:00:00.000Z')
      expect(parsed.isExpired).toBe(false)
    })

    it('rejects cursor with invalid format', () => {
      expect(() => parseCursor('not-a-valid-cursor', 'board_tiles')).toThrow(CursorError)
      expect(() => parseCursor('not-a-valid-cursor', 'board_tiles')).toThrow('Invalid cursor format')
    })

    it('rejects cursor with invalid signature', () => {
      const cursor = signCursor(mockPayload)
      const [payload] = cursor.split('.')
      const tamperedCursor = `${payload}.invalid-signature`

      expect(() => parseCursor(tamperedCursor, 'board_tiles', 'board-123')).toThrow(CursorError)
      expect(() => parseCursor(tamperedCursor, 'board_tiles', 'board-123')).toThrow(
        'Invalid cursor signature'
      )
    })

    it('rejects cursor with tampered payload', () => {
      const cursor = signCursor(mockPayload)
      const [, signature] = cursor.split('.')
      const tamperedPayload = Buffer.from(
        JSON.stringify({ ...mockPayload, itemId: 'hacked' })
      ).toString('base64url')
      const tamperedCursor = `${tamperedPayload}.${signature}`

      expect(() => parseCursor(tamperedCursor, 'board_tiles', 'board-123')).toThrow(CursorError)
    })

    it('rejects cursor for wrong resource type', () => {
      const cursor = signCursor(mockPayload)

      expect(() => parseCursor(cursor, 'boards')).toThrow(CursorError)
      expect(() => parseCursor(cursor, 'boards')).toThrow(
        'Cursor is for board_tiles, expected boards'
      )
    })

    it('rejects cursor for wrong resource ID (cross-board replay)', () => {
      const cursor = signCursor(mockPayload)

      expect(() => parseCursor(cursor, 'board_tiles', 'different-board')).toThrow(CursorError)
      expect(() => parseCursor(cursor, 'board_tiles', 'different-board')).toThrow(
        'Cursor cannot be replayed across different resources'
      )
    })

    it('allows cursor without resourceId when not expected', () => {
      const payloadWithoutResourceId: CursorPayload = {
        resourceType: 'boards',
        sortKey: '2024-01-15T10:00:00.000Z',
        sortKeyName: 'updated_at',
        itemId: 'board-789',
        direction: 'next',
        pageSize: 20,
        issuedAt: Date.now(),
      }
      const cursor = signCursor(payloadWithoutResourceId)
      const parsed = parseCursor(cursor, 'boards')

      expect(parsed.resourceType).toBe('boards')
      expect(parsed.resourceId).toBeUndefined()
    })
  })

  describe('cursor expiration', () => {
    beforeEach(() => {
      vi.useFakeTimers()
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it('marks cursor as expired after 24 hours', () => {
      const now = Date.now()
      vi.setSystemTime(now)

      const cursor = signCursor({ ...mockPayload, issuedAt: now })

      // Just under 24 hours - should not be expired
      vi.setSystemTime(now + 23 * 60 * 60 * 1000)
      let parsed = parseCursor(cursor, 'board_tiles', 'board-123')
      expect(parsed.isExpired).toBe(false)

      // Just over 24 hours - should be expired
      vi.setSystemTime(now + 25 * 60 * 60 * 1000)
      parsed = parseCursor(cursor, 'board_tiles', 'board-123')
      expect(parsed.isExpired).toBe(true)
    })
  })

  describe('createNextCursor', () => {
    interface TestItem {
      id: string
      created_at: Date
      name: string
    }

    const testItems: TestItem[] = [
      { id: '1', created_at: new Date('2024-01-01'), name: 'Item 1' },
      { id: '2', created_at: new Date('2024-01-02'), name: 'Item 2' },
      { id: '3', created_at: new Date('2024-01-03'), name: 'Item 3' },
    ]

    it('creates cursor when there are more items', () => {
      const cursor = createNextCursor(testItems, {
        resourceType: 'boards',
        sortKeyName: 'created_at',
        sortKeyExtractor: (item) => item.created_at.toISOString(),
        itemIdExtractor: (item) => item.id,
        pageSize: 20,
        hasMore: true,
      })

      expect(cursor).toBeTruthy()

      const parsed = parseCursor(cursor!, 'boards')
      expect(parsed.itemId).toBe('3')
      expect(parsed.sortKey).toBe('2024-01-03T00:00:00.000Z')
    })

    it('returns null when there are no more items', () => {
      const cursor = createNextCursor(testItems, {
        resourceType: 'boards',
        sortKeyName: 'created_at',
        sortKeyExtractor: (item) => item.created_at.toISOString(),
        itemIdExtractor: (item) => item.id,
        pageSize: 20,
        hasMore: false,
      })

      expect(cursor).toBeNull()
    })

    it('returns null for empty items array', () => {
      const cursor = createNextCursor([], {
        resourceType: 'boards',
        sortKeyName: 'created_at',
        sortKeyExtractor: (item: TestItem) => item.created_at.toISOString(),
        itemIdExtractor: (item: TestItem) => item.id,
        pageSize: 20,
        hasMore: true,
      })

      expect(cursor).toBeNull()
    })

    it('includes resourceId when provided', () => {
      const cursor = createNextCursor(testItems, {
        resourceType: 'board_tiles',
        resourceId: 'board-abc',
        sortKeyName: 'created_at',
        sortKeyExtractor: (item) => item.created_at.toISOString(),
        itemIdExtractor: (item) => item.id,
        pageSize: 50,
        hasMore: true,
      })

      const parsed = parseCursor(cursor!, 'board_tiles', 'board-abc')
      expect(parsed.resourceId).toBe('board-abc')
    })
  })

  describe('validateCursor', () => {
    beforeEach(() => {
      vi.useFakeTimers()
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it('returns null for undefined cursor', () => {
      const result = validateCursor(undefined, 'boards')
      expect(result).toBeNull()
    })

    it('returns parsed cursor for valid cursor', () => {
      const now = Date.now()
      vi.setSystemTime(now)

      const cursor = signCursor({ ...mockPayload, issuedAt: now })
      const result = validateCursor(cursor, 'board_tiles', 'board-123')

      expect(result).toBeTruthy()
      expect(result?.itemId).toBe('tile-456')
    })

    it('throws for expired cursor', () => {
      const now = Date.now()
      vi.setSystemTime(now)

      const cursor = signCursor({ ...mockPayload, issuedAt: now })

      // Move time forward 25 hours
      vi.setSystemTime(now + 25 * 60 * 60 * 1000)

      expect(() => validateCursor(cursor, 'board_tiles', 'board-123')).toThrow(CursorError)
      expect(() => validateCursor(cursor, 'board_tiles', 'board-123')).toThrow('Cursor has expired')
    })
  })

  describe('CursorError', () => {
    it('has correct error codes', () => {
      const error = new CursorError('EXPIRED', 'Test message')
      expect(error.code).toBe('EXPIRED')
      expect(error.message).toBe('Test message')
      expect(error.name).toBe('CursorError')
    })
  })
})
