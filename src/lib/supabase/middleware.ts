import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { applySecurityHeaders } from '@/lib/security/headers'

type CookieToSet = { name: string; value: string; options: CookieOptions }

function isTestAuthBypassEnabled(): boolean {
  const appEnv = process.env.APP_ENV ?? 'production'
  const isLocalOrTest = appEnv === 'local' || appEnv === 'test'
  const bypassEnabled = process.env.ENABLE_TEST_AUTH_BYPASS === 'true'
  const hasTestUser = !!process.env.TEST_USER_ID
  return isLocalOrTest && bypassEnabled && hasTestUser
}

export async function updateSession(request: NextRequest) {
  const pathname = request.nextUrl.pathname
  
  // Fast path: routes that handle their own auth - skip Supabase entirely
  // These routes:
  // - boards/:id - validates via requireBoardAccess (owner/public/viewer/share token)
  // - tiles/:id - validates via requireTileAccess (owner/visibility/board access)
  // - b/:token - validates share token directly (no auth needed)
  // Token refresh still happens on other routes (dashboard, settings, etc.)
  const isSelfAuthRoute = 
    /^\/boards\/[^/]+$/.test(pathname) ||
    /^\/tiles\/[^/]+$/.test(pathname) ||
    /^\/b\/[^/]+$/.test(pathname)

  if (isSelfAuthRoute) {
    return applySecurityHeaders(NextResponse.next({ request }))
  }

  let supabaseResponse = NextResponse.next({
    request,
  })

  // The SSR client can only restore a session from request cookies.
  if (!request.headers.has('cookie')) {
    return finishSession(request, supabaseResponse, false)
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet: CookieToSet[]) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        supabaseResponse = NextResponse.next({
          request,
        })
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        )
      },
    },
  })

  // IMPORTANT: Avoid writing any logic between createServerClient and
  // supabase.auth.getUser(). A simple mistake could make it very hard to debug
  // issues with users being randomly logged out.

  const {
    data: { user },
  } = await supabase.auth.getUser()

  return finishSession(request, supabaseResponse, !!user)
}

function finishSession(request: NextRequest, supabaseResponse: NextResponse, hasUser: boolean) {
  // Define protected routes
  const isProtectedRoute = request.nextUrl.pathname.startsWith('/dashboard') ||
    request.nextUrl.pathname.startsWith('/boards') ||
    request.nextUrl.pathname.startsWith('/tiles') ||
    request.nextUrl.pathname.startsWith('/settings')

  const isApiRoute = request.nextUrl.pathname.startsWith('/api')

  // Don't redirect API routes (they handle their own auth)
  if (isApiRoute) {
    return applySecurityHeaders(supabaseResponse)
  }

  // Check if test auth bypass is enabled
  const bypassEnabled = isTestAuthBypassEnabled()
  const isAuthenticated = hasUser || bypassEnabled

  // Redirect unauthenticated users from protected routes to login
  if (!isAuthenticated && isProtectedRoute) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    url.searchParams.set('redirect', request.nextUrl.pathname)
    return applySecurityHeaders(NextResponse.redirect(url))
  }

  return applySecurityHeaders(supabaseResponse)
}
