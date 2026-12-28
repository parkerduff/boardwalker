import { beforeEach, expect, it, vi } from 'vitest'
import { CursorError } from '@/lib/pagination'
import { POST } from './route'

const { session, page } = vi.hoisted(() => ({ session: vi.fn(), page: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getOptionalSessionUser: session }))
vi.mock('@/lib/services/dashboard-boards', () => ({ dashboardPage: page }))

function request(body: unknown) {
  return POST(new Request('http://localhost/dashboard/boards', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }))
}

const selection = { sort: 'name', filter: 'public', cursor: 'next' }

beforeEach(() => {
  vi.resetAllMocks()
  session.mockResolvedValue({ id: 'viewer' })
})

it('requires a session before listing boards', async () => {
  session.mockResolvedValue(null)
  expect((await request(selection)).status).toBe(401)
  expect(page).not.toHaveBeenCalled()
})

it('rejects unknown selections and expired cursors', async () => {
  expect((await request({ ...selection, sort: 'unknown' })).status).toBe(400)
  expect((await request({ ...selection, filter: 'unknown' })).status).toBe(400)
  expect(page).not.toHaveBeenCalled()
  page.mockRejectedValue(new CursorError('EXPIRED', 'Expired'))
  expect((await request(selection)).status).toBe(400)
})

it('returns a fresh, session-scoped page on each visit', async () => {
  page.mockResolvedValueOnce({ boards: [{ id: 'a' }] }).mockResolvedValueOnce({ boards: [] })
  const first = await request({ ...selection, userId: 'other' })
  expect(page).toHaveBeenCalledWith('viewer', 'name', 'public', 'next', 24)
  expect(first.headers.get('cache-control')).toBe('private, no-store')
  expect(await first.json()).toEqual({ boards: [{ id: 'a' }] })
  expect(await (await request(selection)).json()).toEqual({ boards: [] })
})
