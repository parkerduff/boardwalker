import { isPersonal } from './personal'

/** What to call someone. Logins are shown only among the people on a private list. */
export function personName(person: { username: string | null; email?: string } | null | undefined): string | null {
  if (person?.username) return '@' + person.username
  return isPersonal && person?.email ? person.email.split('@')[0] : null
}
