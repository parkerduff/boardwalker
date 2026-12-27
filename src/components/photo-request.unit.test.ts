import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { canLoadAnonymously, noteAnonymousImageFailed, noteShareImageLoaded } from './photo-request'

const storage = 'https://images.example'
const photo = storage + '/storage/v1/object/sign/tiles/photo.webp?token=first'
const next = storage + '/storage/v1/object/sign/tiles/next.webp?token=second'

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', storage)
  vi.stubGlobal('window', { location: new URL('https://app.example') })
})

afterEach(() => {
  noteAnonymousImageFailed()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it('opts in only after share preparation succeeds and backs off on display failure', () => {
  expect(canLoadAnonymously(photo)).toBe(false)
  noteShareImageLoaded('data:image/png;base64,AA==')
  expect(canLoadAnonymously(photo)).toBe(false)
  noteShareImageLoaded(photo)
  expect(canLoadAnonymously(next)).toBe(true)
  noteAnonymousImageFailed()
  expect(canLoadAnonymously(next)).toBe(false)
})

it('leaves other origins, unsigned paths and same-origin images alone', () => {
  noteShareImageLoaded(photo)
  expect(canLoadAnonymously(next.replace(storage, storage + '.other.example'))).toBe(false)
  expect(canLoadAnonymously(next.split('?')[0])).toBe(false)
  expect(canLoadAnonymously(next.replace('/sign/', '/authenticated/'))).toBe(false)
  expect(canLoadAnonymously('/api/library?path=photo')).toBe(false)
  vi.stubGlobal('window', { location: new URL(storage) })
  expect(canLoadAnonymously(next)).toBe(false)
})
