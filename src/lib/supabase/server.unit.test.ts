import { describe, expect, it, vi } from 'vitest'
import { hasSessionCookieForPrefetch } from './server'

vi.mock('@/lib/env', () => ({
  env: { NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co' },
}))

describe('account prefetch hint', () => {
  it.each([
    [[], false],
    [['theme', 'sb-other-auth-token', 'sb-example-auth-token-code-verifier'], false],
    [['sb-example-auth-token'], true],
    [['sb-example-auth-token.0', 'sb-example-auth-token.1'], true],
  ] as const)('checks cookie names %j without authenticating', (names, expected) => {
    expect(hasSessionCookieForPrefetch(new Set<string>(names))).toBe(expected)
  })
})
