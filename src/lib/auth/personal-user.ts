import { headers } from 'next/headers'
import { db } from '@/lib/db/client'
import { libraryOwnerId, sharingEnabled } from '@/lib/personal'
import { personalLogin } from '@/lib/personal-access'
import type { User } from './materialize-user'

const unclaimed = 'library@localhost.invalid'

const people = () => (process.env.BOARDWALKER_PEOPLE ?? '').toLowerCase().split(',').filter(Boolean)

/** Everyone who may open this library, or null where there is no list. */
export const personalPeople = () => (process.env.BOARDWALKER_ORIGIN ? people() : null)

/**
 * The account for a login on the list. The library that existed before accounts
 * goes to the first person on the list, once. Reordering the list later does not
 * move it, because the account then carries that person's login.
 */
export async function personalAccount(login: string): Promise<User> {
  const existing = await db.user.findUnique({ where: { email: login } })
  if (existing) return existing

  let id: string | undefined
  if (login === people()[0]) {
    await db.user.updateMany({ where: { id: libraryOwnerId, email: unclaimed }, data: { email: login } })
    const claimed = await db.user.findUnique({ where: { id: libraryOwnerId } })
    if (claimed?.email === login) return claimed
    if (!claimed) id = libraryOwnerId
  }
  try {
    return await db.user.create({ data: { id: id ?? crypto.randomUUID(), email: login } })
  } catch (error) {
    // Two first requests can arrive together. Use the account the other one made.
    const winner = await db.user.findUnique({ where: { email: login } })
    if (winner) return winner
    throw error
  }
}

/** The person making this request, or null if nobody on the list is. */
export async function personalUser(): Promise<User | null> {
  if (sharingEnabled) {
    const login = personalLogin(await headers())
    return login ? personalAccount(login) : null
  }
  const owner = await db.user.findUnique({ where: { id: libraryOwnerId } })
  return owner ?? db.user.upsert({
    where: { id: libraryOwnerId },
    create: { id: libraryOwnerId, email: unclaimed },
    update: {},
  })
}
