import { db } from '@/lib/db/client'
import { isInviteOnlyEnabled } from '@/lib/env'

export function canonicalizeEmail(email: string): string {
  return email.toLowerCase().trim()
}

export async function isEmailAllowed(email: string): Promise<boolean> {
  if (!isInviteOnlyEnabled()) {
    return true
  }

  const canonicalEmail = canonicalizeEmail(email)

  const allowed = await db.allowedEmail.findUnique({
    where: { email: canonicalEmail },
  })

  return allowed !== null
}

export async function addAllowedEmail(
  email: string,
  createdById?: string,
  note?: string
): Promise<void> {
  const canonicalEmail = canonicalizeEmail(email)

  await db.allowedEmail.upsert({
    where: { email: canonicalEmail },
    update: { note },
    create: {
      email: canonicalEmail,
      created_by: createdById,
      note,
    },
  })
}

export async function removeAllowedEmail(email: string): Promise<void> {
  const canonicalEmail = canonicalizeEmail(email)

  await db.allowedEmail.delete({
    where: { email: canonicalEmail },
  })
}

export async function listAllowedEmails(): Promise<
  { email: string; note: string | null; created_at: Date }[]
> {
  const emails = await db.allowedEmail.findMany({
    select: {
      email: true,
      note: true,
      created_at: true,
    },
    orderBy: { created_at: 'desc' },
  })

  return emails
}
