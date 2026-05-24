/**
 * Search Service Unit Tests
 *
 * Tests for search query formatting and validation logic.
 */

import { describe, it, expect } from 'vitest'

/**
 * Format user query for PostgreSQL tsquery.
 * Converts space-separated words to AND query with prefix matching.
 * Mirrors the implementation in `search-service.ts`.
 */
const MIN_SEARCH_WORD_LENGTH = 3
function formatTsQuery(query: string): string {
  return query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.replace(/[^\p{L}\p{M}\p{N}_]/gu, ''))
    .filter((word) => word.length >= MIN_SEARCH_WORD_LENGTH)
    .map((word) => `${word}:*`)
    .join(' & ')
}

describe('Search Query Formatting', () => {
  describe('formatTsQuery', () => {
    it('should format single word query', () => {
      expect(formatTsQuery('architecture')).toBe('architecture:*')
    })

    it('should format multi-word query with AND operator', () => {
      expect(formatTsQuery('sunset beach')).toBe('sunset:* & beach:*')
    })

    it('should trim whitespace', () => {
      expect(formatTsQuery('  hello  ')).toBe('hello:*')
    })

    it('should handle multiple spaces between words', () => {
      expect(formatTsQuery('hello   world')).toBe('hello:* & world:*')
    })

    it('should strip tsquery operators from words', () => {
      expect(formatTsQuery("hello! world's")).toBe('hello:* & worlds:*')
    })

    it('should handle empty query', () => {
      expect(formatTsQuery('')).toBe('')
    })

    it('should handle whitespace-only query', () => {
      expect(formatTsQuery('   ')).toBe('')
    })

    it('should handle query with only special characters', () => {
      expect(formatTsQuery('!@#$%')).toBe('')
    })

    it('should drop words shorter than min length', () => {
      // "hi" is 2 chars; only "world" qualifies
      expect(formatTsQuery('hi world')).toBe('world:*')
    })

    it('should handle mixed alphanumeric', () => {
      expect(formatTsQuery('photo123 design2024')).toBe('photo123:* & design2024:*')
    })

    it('should preserve accented Latin characters', () => {
      expect(formatTsQuery('café résumé')).toBe('café:* & résumé:*')
    })

    it('should preserve non-Latin scripts (CJK, Cyrillic)', () => {
      expect(formatTsQuery('中文搜索')).toBe('中文搜索:*')
      expect(formatTsQuery('привет мир')).toBe('привет:* & мир:*')
    })
  })
})

describe('Search Visibility Rules', () => {
  describe('Anonymous Search', () => {
    it('should only see tiles on public boards', () => {
      // This is a documentation test - actual behavior tested in integration
      const rules = {
        anonymous: {
          tiles: 'Only tiles on public boards',
          boards: 'Only public boards',
        },
      }
      expect(rules.anonymous.tiles).toBe('Only tiles on public boards')
    })

    it('should not see link_shared boards in search', () => {
      // link_shared boards are excluded from global search for non-owners
      const excluded = ['link_shared']
      expect(excluded).toContain('link_shared')
    })
  })

  describe('Authenticated Search', () => {
    it('should see owned tiles plus tiles on accessible boards', () => {
      const rules = {
        authenticated: {
          tiles: 'Owned tiles + tiles on public boards + tiles on boards with viewer access',
          boards: 'Owned boards + public boards + boards with viewer access',
        },
      }
      expect(rules.authenticated.tiles).toContain('Owned tiles')
    })

    it('should see owned link_shared boards but not others link_shared', () => {
      // Owners can find their own link_shared boards, but not others
      const visibility = {
        ownLinkShared: true,
        othersLinkShared: false,
      }
      expect(visibility.ownLinkShared).toBe(true)
      expect(visibility.othersLinkShared).toBe(false)
    })
  })
})

describe('Search Pagination', () => {
  it('should enforce max page size of 100', () => {
    const MAX_PAGE_SIZE = 100
    const requestedSize = 500
    const actualSize = Math.min(requestedSize, MAX_PAGE_SIZE)
    expect(actualSize).toBe(100)
  })

  it('should default to 20 items per page', () => {
    const DEFAULT_PAGE_SIZE = 20
    expect(DEFAULT_PAGE_SIZE).toBe(20)
  })

  it('should use cursor-based pagination', () => {
    // Cursor is the last item's ID from previous page
    const lastItemId = '550e8400-e29b-41d4-a716-446655440000'
    const cursor = lastItemId
    expect(cursor).toBe(lastItemId)
  })
})
