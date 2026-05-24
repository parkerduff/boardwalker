import { describe, it, expect } from 'vitest'
import { canonicalizeEmail } from './invite-gate'

describe('invite-gate', () => {
  describe('canonicalizeEmail', () => {
    it('lowercases email', () => {
      expect(canonicalizeEmail('TEST@Example.COM')).toBe('test@example.com')
    })

    it('trims whitespace', () => {
      expect(canonicalizeEmail('  test@example.com  ')).toBe('test@example.com')
    })

    it('handles combined cases', () => {
      expect(canonicalizeEmail('  TEST@Example.COM  ')).toBe('test@example.com')
    })

    it('handles already canonical email', () => {
      expect(canonicalizeEmail('test@example.com')).toBe('test@example.com')
    })
  })
})
