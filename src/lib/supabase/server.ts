import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { env } from '@/lib/env'

type CookieToSet = { name: string; value: string; options: CookieOptions }

// Prefetch hint only, never proof of authentication. Supabase SSR stores
// the default project key either whole or in chunks starting at .0.
export function hasSessionCookieForPrefetch(store: Pick<Awaited<ReturnType<typeof cookies>>, 'has'>) {
  const url = env.NEXT_PUBLIC_SUPABASE_URL
  if (!url) return false
  const project = new URL(url).hostname.split('.')[0]
  const key = `sb-${project}-auth-token`
  return store.has(key) || store.has(`${key}.0`)
}

export async function createClient() {
  const cookieStore = await cookies()

  return createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet: CookieToSet[]) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          )
        } catch {
          // The `setAll` method was called from a Server Component.
          // This can be ignored if you have middleware refreshing user sessions.
        }
      },
    },
  })
}

export async function createServiceClient() {
  const cookieStore = await cookies()

  return createServerClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet: CookieToSet[]) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          )
        } catch {
          // Ignore in Server Components
        }
      },
    },
  })
}
