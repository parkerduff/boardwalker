import { createClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'
import { isEmailAllowed, canonicalizeEmail } from '@/lib/auth/invite-gate'

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const next = searchParams.get('next') ?? '/dashboard'

  if (code) {
    const supabase = await createClient()
    const { data, error } = await supabase.auth.exchangeCodeForSession(code)

    if (error) {
      return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(error.message)}`)
    }

    // Check invite-only gate for OAuth users
    if (data.user?.email) {
      const allowed = await isEmailAllowed(canonicalizeEmail(data.user.email))

      if (!allowed) {
        // Sign out the user since they're not allowed
        await supabase.auth.signOut()
        return NextResponse.redirect(
          `${origin}/login?error=${encodeURIComponent('Your email is not on the invite list. Please contact an admin for access.')}`
        )
      }
    }

    return NextResponse.redirect(`${origin}${next}`)
  }

  // No code present - redirect to login with error
  return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent('Authorization code missing')}`)
}
