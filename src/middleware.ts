import { NextResponse, type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/middleware'
import { applySecurityHeaders } from '@/lib/security/headers'
import { isPersonal } from '@/lib/personal'
import { personalOrigin } from '@/lib/personal-access'

export async function middleware(request: NextRequest) {
  if (!isPersonal) return updateSession(request)

  const origin = personalOrigin(request.headers)
  if (!origin) return new NextResponse(null, { status: 403 })

  const path = request.nextUrl.pathname
  if (['/', '/login', '/signup'].includes(path)) {
    return NextResponse.redirect(new URL('/dashboard', origin))
  }
  if (/^\/(auth|b|api\/(keys|users|bookmarks|oembed|cron|boards\/by-token|boards\/[^/]+\/(viewers|share-links)))(\/|$)/i.test(path)) {
    return new NextResponse(null, { status: 404 })
  }
  return applySecurityHeaders(NextResponse.next())
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
