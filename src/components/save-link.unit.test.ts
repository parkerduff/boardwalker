import { afterEach, expect, it, vi } from 'vitest'
import { readLink, saveLink } from './save-link'

afterEach(() => vi.unstubAllGlobals())

it.each([
  ['https://x.com/nasa/status/123?s=46', 'https://x.com/nasa/status/123?s=46'],
  ['  Look at this https://www.instagram.com/p/abc12/ ', 'https://www.instagram.com/p/abc12/'],
  ['x.com/nasa/status/123', 'https://x.com/nasa/status/123'],
])('reads the link in %j', (text, link) => {
  expect(readLink(text)).toBe(link)
})

it.each(['', 'oak shelf', 'ftp://example.com/a', 'https://a.example https://b.example', 'https://'])('refuses %j', (text) => {
  expect(readLink(text)).toBeNull()
})

it('sends the link with its key and reports what was saved', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json(
    { data: [{ media_count: 3 }], warnings: ['1 photo could not be saved'] }, { status: 201 }
  ))
  vi.stubGlobal('fetch', fetch)
  const body = { url: 'https://x.com/nasa/status/123', board_id: 'board' }
  await expect(saveLink(body, 'key')).resolves.toBe('Saved 3 photos. 1 photo could not be saved')
  const [path, options] = fetch.mock.calls[0]
  expect(path).toBe('/api/tiles')
  expect(options.headers['Idempotency-Key']).toBe('key')
  expect(JSON.parse(options.body)).toEqual(body)
})

it('explains a refused or unconfirmed save', async () => {
  const body = { url: 'https://x.com/nasa/status/123', board_id: 'board' }
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ error: { message: 'X did not return this post.' } }, { status: 400 })))
  await expect(saveLink(body, 'key')).rejects.toThrow('X did not return this post.')
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
  await expect(saveLink(body, 'key')).rejects.toThrow('Could not confirm the save')
})
