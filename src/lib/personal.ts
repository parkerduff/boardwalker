// Browser components receive the server's deployment choice from the app layout.
export const isPersonal = process.env.BOARDWALKER_MODE === 'personal'
// Alone on one computer there is nobody to share with. Behind Tailscale there is.
export const sharingEnabled = !isPersonal || process.env.BOARDWALKER_CONTAINER === 'true'
export const libraryOwnerId = '90b4db30-c809-4a80-b704-716b67955ebd'

if (isPersonal) {
  const database = new URL(process.env.DATABASE_URL || 'about:blank')
  const container = process.env.BOARDWALKER_CONTAINER === 'true'
  const databaseHost = container
    ? 'postgres:5432'
    : '127.0.0.1:' + (process.env.BOARDWALKER_INTERNAL_PG_PORT || '55438')
  if (
    process.env.APP_ENV !== 'local' ||
    !process.env.BOARDWALKER_DIR ||
    database.host !== databaseHost ||
    database.pathname !== '/boardwalker' ||
    database.search
  ) {
    throw new Error('Start the personal library with npm run personal')
  }
  // A container is reached through a private address, so it must name who may use it.
  if (container && (!process.env.BOARDWALKER_ORIGIN?.startsWith('https://') || !process.env.BOARDWALKER_PEOPLE)) {
    throw new Error('Set BOARDWALKER_ORIGIN and BOARDWALKER_PEOPLE')
  }
}
