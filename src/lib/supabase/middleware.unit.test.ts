import { NextRequest } from 'next/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createServerClient } from '@supabase/ssr'
import { updateSession } from './middleware'

vi.mock('@supabase/ssr', () => ({
  createServerClient: vi.fn(() => ({
    auth: { getUser: async () => ({ data: { user: { id: 'user' } } }) },
  })),
}))

describe('session middleware', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.clearAllMocks()
  })

  it.each(['/login', '/signup', '/', '/help', '/api/search/tiles'])(
    'skips auth work but keeps security headers for cookie-free %s',
    async (path) => {
      vi.stubEnv('ENABLE_TEST_AUTH_BYPASS', 'false')
      const response = await updateSession(
        new NextRequest('http://localhost' + path)
      )
      expect(response.status).toBe(200)
      expect(response.headers.get('x-frame-options')).toBe('DENY')
      expect(createServerClient).not.toHaveBeenCalled()
    }
  )

  it('still redirects anonymous dashboard requests', async () => {
    vi.stubEnv('ENABLE_TEST_AUTH_BYPASS', 'false')
    const response = await updateSession(
      new NextRequest('http://localhost/dashboard')
    )
    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe(
      'http://localhost/login?redirect=%2Fdashboard'
    )
    expect(createServerClient).not.toHaveBeenCalled()
  })

  it('still verifies the session when cookies exist', async () => {
    vi.stubEnv('ENABLE_TEST_AUTH_BYPASS', 'false')
    const request = new NextRequest('http://localhost/dashboard', {
      headers: { cookie: 'session=fixture' },
    })
    expect((await updateSession(request)).status).toBe(200)
    expect(createServerClient).toHaveBeenCalledOnce()
  })
})
