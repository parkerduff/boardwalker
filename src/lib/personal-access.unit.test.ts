import { describe, expect, it } from 'vitest'
import { personalOrigin } from './personal-access'

const origin = 'https://home.example.ts.net'
const owner = 'me@example.com'
const ask = (headers: Record<string, string>, to: string | undefined = origin, as: string | undefined = owner) =>
  personalOrigin(new Headers(headers), to, as)

describe('a library on a private address', () => {
  const mine = { host: 'home.example.ts.net', 'tailscale-user-login': owner }

  it('accepts its owner', () => {
    expect(ask(mine)).toBe(origin)
    expect(ask({ ...mine, origin, 'sec-fetch-site': 'same-origin' })).toBe(origin)
  })

  it.each([
    ['no identity', { host: mine.host }],
    ['another person', { ...mine, 'tailscale-user-login': 'other@example.com' }],
    ['a loopback host', { ...mine, host: '127.0.0.1:3000' }],
    ['another host', { ...mine, host: 'evil.example' }],
    ['another origin', { ...mine, origin: 'https://evil.example' }],
    ['a cross-site request', { ...mine, 'sec-fetch-site': 'cross-site' }],
  ])('refuses %s', (_, headers) => {
    expect(ask(headers)).toBeNull()
  })

  it('refuses everyone when no owner is set', () => {
    expect(ask(mine, origin, '')).toBeNull()
    expect(ask({ ...mine, 'tailscale-user-login': '' }, origin, '')).toBeNull()
  })
})

describe('a library on this computer', () => {
  it('accepts only loopback hosts', () => {
    expect(ask({ host: 'localhost:3000' }, '')).toBe('http://localhost:3000')
    expect(ask({ host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' }, '')).toBe('http://127.0.0.1:3000')
    expect(ask({ host: 'home.example.ts.net' }, '')).toBeNull()
    expect(ask({ host: '127.0.0.1:3000', origin: 'https://evil.example' }, '')).toBeNull()
  })
})
