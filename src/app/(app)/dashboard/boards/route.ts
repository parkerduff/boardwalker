import { z } from 'zod'
import { getOptionalSessionUser } from '@/lib/auth'
import { CursorError } from '@/lib/pagination'
import { dashboardPage } from '@/lib/services/dashboard-boards'

const query = z.object({
  sort: z.enum(['updated', 'created', 'name', 'tiles']),
  filter: z.enum(['all', 'private', 'public', 'link_shared', 'invited']),
  cursor: z.string().min(1).max(4096).optional(),
})

// A read outside the server action queue lets a board open while the list loads.
export async function POST(request: Request) {
  if (request.headers.get('content-type') !== 'application/json') {
    return new Response(null, { status: 415 })
  }
  const user = await getOptionalSessionUser()
  if (!user) return new Response(null, { status: 401 })
  const parsed = query.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return new Response(null, { status: 400 })

  const { sort, filter, cursor } = parsed.data
  try {
    const page = await dashboardPage(user.id, sort, filter, cursor, 24)
    return Response.json(page, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    if (error instanceof CursorError) return new Response(null, { status: 400 })
    throw error
  }
}
