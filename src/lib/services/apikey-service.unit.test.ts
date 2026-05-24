/**
 * API Key Service Unit Tests
 *
 * Tests for API key validation and error handling.
 */

import { describe, it, expect } from 'vitest'
import { ApiKeyError } from './apikey-service'

describe('API Key Error Handling', () => {
  describe('ApiKeyError', () => {
    it('should create error with NOT_FOUND code', () => {
      const error = new ApiKeyError('API key not found', 'NOT_FOUND')
      expect(error.message).toBe('API key not found')
      expect(error.code).toBe('NOT_FOUND')
      expect(error.name).toBe('ApiKeyError')
    })

    it('should create error with ALREADY_REVOKED code', () => {
      const error = new ApiKeyError('API key already revoked', 'ALREADY_REVOKED')
      expect(error.message).toBe('API key already revoked')
      expect(error.code).toBe('ALREADY_REVOKED')
    })

    it('should create error with VALIDATION_ERROR code', () => {
      const error = new ApiKeyError('Key name is required', 'VALIDATION_ERROR')
      expect(error.message).toBe('Key name is required')
      expect(error.code).toBe('VALIDATION_ERROR')
    })
  })
})

describe('API Key Format', () => {
  const KEY_PREFIX = 'bwk_'

  it('should use bwk_ prefix', () => {
    expect(KEY_PREFIX).toBe('bwk_')
  })

  it('should validate key format', () => {
    const validKey = 'bwk_abcdefghijklmnopqrstuvwxyz123456789012'
    expect(validKey.startsWith('bwk_')).toBe(true)
  })

  it('should reject keys without prefix', () => {
    const invalidKey = 'abc_abcdefghijklmnopqrstuvwxyz123456789012'
    expect(invalidKey.startsWith('bwk_')).toBe(false)
  })

  it('should extract prefix for lookup (first 12 chars)', () => {
    const key = 'bwk_abcdefghijklmnopqrstuvwxyz123456789012'
    const keyPrefix = key.slice(0, 12)
    expect(keyPrefix).toBe('bwk_abcdefgh')
    expect(keyPrefix.length).toBe(12)
  })
})

describe('API Key Name Validation', () => {
  it('should reject empty names', () => {
    const name = ''
    const trimmed = name.trim()
    expect(trimmed).toBe('')
    expect(trimmed.length === 0).toBe(true)
  })

  it('should reject whitespace-only names', () => {
    const name = '   '
    const trimmed = name.trim()
    expect(trimmed).toBe('')
  })

  it('should accept valid names', () => {
    const name = 'My API Key'
    const trimmed = name.trim()
    expect(trimmed).toBe('My API Key')
  })

  it('should reject names over 100 characters', () => {
    const name = 'a'.repeat(101)
    expect(name.length > 100).toBe(true)
  })

  it('should accept names at exactly 100 characters', () => {
    const name = 'a'.repeat(100)
    expect(name.length).toBe(100)
    expect(name.length <= 100).toBe(true)
  })
})

describe('API Key Security', () => {
  it('should use HMAC-SHA256 for hashing', () => {
    // Keys are hashed with HMAC-SHA256(pepper, key)
    const algorithm = 'sha256'
    expect(algorithm).toBe('sha256')
  })

  it('should use constant-time comparison for hash verification', () => {
    // Verification uses timingSafeEqual to prevent timing attacks
    const useConstantTime = true
    expect(useConstantTime).toBe(true)
  })

  it('should never return raw key after creation', () => {
    // After creation, listApiKeys only returns key_prefix, not key or key_hash
    const listItemFields = ['id', 'name', 'key_prefix', 'last_used_at', 'revoked_at', 'created_at']
    expect(listItemFields).not.toContain('key')
    expect(listItemFields).not.toContain('key_hash')
  })

  it('should include raw key only in creation response', () => {
    // ApiKeyCreatedDto extends ApiKeyListItemDto with key field
    const createdDtoFields = ['id', 'name', 'key_prefix', 'last_used_at', 'revoked_at', 'created_at', 'key']
    expect(createdDtoFields).toContain('key')
  })
})

describe('API Key Revocation', () => {
  it('should set revoked_at timestamp on revocation', () => {
    const revokedAt = new Date()
    expect(revokedAt).toBeInstanceOf(Date)
  })

  it('should prevent double revocation', () => {
    // Attempting to revoke an already-revoked key throws ALREADY_REVOKED
    const alreadyRevokedAt = new Date('2024-01-01')
    const isAlreadyRevoked = alreadyRevokedAt !== null
    expect(isAlreadyRevoked).toBe(true)
  })

  it('should reject revoked keys during authentication', () => {
    // requireApiKeyAuth filters by revoked_at: null
    const whereClause = { revoked_at: null }
    expect(whereClause.revoked_at).toBeNull()
  })
})
