import { NextResponse, type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/middleware'
import { applySecurityHeaders } from '@/lib/security/headers'
import { isPersonal } from '@/lib/personal'

export async function middleware(request: NextRequest) {
  if (!isPersonal) return updateSession(request)

  // The personal server binds to loopback. Reject foreign browser origins and hosts too.
  const host = request.headers.get('host')
  const origin = request.headers.get('origin')
  const site = request.headers.get('sec-fetch-site')
  if ((host !== '127.0.0.1:3000' && host !== 'localhost:3000') ||
      (origin && origin !== 'http://' + host) ||
      (site && site !== 'same-origin' && site !== 'none')) {
    return new NextResponse(null, { status: 403 })
  }

  const path = request.nextUrl.pathname
  if (['/', '/login', '/signup'].includes(path)) {
    return NextResponse.redirect(new URL('/dashboard', 'http://' + host))
  }
  if (/^\/(auth|b|api\/(keys|users|bookmarks|oembed|cron|boards\/by-token|boards\/[^/]+\/(viewers|share-links)))(\/|$)/i.test(path)) {
    return new NextResponse(null, { status: 404 })
  }
  return applySecurityHeaders(NextResponse.next())
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
