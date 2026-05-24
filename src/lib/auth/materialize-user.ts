import { db } from '@/lib/db/client'
import { canonicalizeEmail, isEmailAllowed } from './invite-gate'

export type User = NonNullable<Awaited<ReturnType<typeof db.user.findUnique>>>

export class InviteOnlyError extends Error {
  constructor(email: string) {
    super(`Email ${email} is not on the invite list`)
    this.name = 'InviteOnlyError'
  }
}

export async function materializeUser(supabaseUser: {
  id: string
  email?: string
}): Promise<User> {
  if (!supabaseUser.email) {
    throw new Error('Supabase user has no email')
  }

  const canonicalEmail = canonicalizeEmail(supabaseUser.email)

  // Check invite-only gate
  const allowed = await isEmailAllowed(canonicalEmail)
  if (!allowed) {
    throw new InviteOnlyError(canonicalEmail)
  }

  // Upsert the user - create if doesn't exist, return existing if it does
  const user = await db.user.upsert({
    where: { id: supabaseUser.id },
    update: {
      email: canonicalEmail,
      updated_at: new Date(),
    },
    create: {
      id: supabaseUser.id,
      email: canonicalEmail,
    },
  })

  return user
}

export async function getUserById(id: string): Promise<User | null> {
  return db.user.findUnique({
    where: { id },
  })
}

export async function getUserByEmail(email: string): Promise<User | null> {
  const canonicalEmail = canonicalizeEmail(email)
  return db.user.findUnique({
    where: { email: canonicalEmail },
  })
}
