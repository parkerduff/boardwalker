import { describe, expect, it } from 'vitest'
import { personalOrigin } from './personal-access'

const origin = 'https://home.example.ts.net'
const people = 'me@example.com,Partner@example.com'
const ask = (headers: Record<string, string>, to: string | undefined = origin, as: string | undefined = people) =>
  personalOrigin(new Headers(headers), to, as)

describe('a library on a private address', () => {
  const mine = { host: 'home.example.ts.net', 'tailscale-user-login': 'me@example.com' }

  it('accepts the people on its list', () => {
    expect(ask(mine)).toBe(origin)
    expect(ask({ ...mine, 'tailscale-user-login': 'partner@example.com' })).toBe(origin)
    expect(ask({ ...mine, origin, 'sec-fetch-site': 'same-origin' })).toBe(origin)
  })

  it.each([
    ['no identity', { host: mine.host }],
    ['another person', { ...mine, 'tailscale-user-login': 'other@example.com' }],
    ['part of a login', { ...mine, 'tailscale-user-login': 'example.com' }],
    ['the whole list', { ...mine, 'tailscale-user-login': people }],
    ['a loopback host', { ...mine, host: '127.0.0.1:3000' }],
    ['another host', { ...mine, host: 'evil.example' }],
    ['another origin', { ...mine, origin: 'https://evil.example' }],
    ['a cross-site request', { ...mine, 'sec-fetch-site': 'cross-site' }],
  ])('refuses %s', (_, headers) => {
    expect(ask(headers)).toBeNull()
  })

  const tapped = { ...mine, 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' }
  it('opens a link tapped on another site, and nothing else from there', () => {
    expect(ask(tapped)).toBe(origin)
    expect(ask({ ...tapped, 'sec-fetch-dest': 'iframe' })).toBeNull()
    expect(ask({ ...tapped, 'sec-fetch-mode': 'no-cors' })).toBeNull()
    expect(ask({ ...tapped, 'tailscale-user-login': 'other@example.com' })).toBeNull()
    expect(personalOrigin(new Headers(tapped), origin, people, 'POST')).toBeNull()
  })

  it('refuses everyone when the list is empty', () => {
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
