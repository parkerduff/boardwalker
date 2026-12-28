// Browser components receive the server's deployment choice from the app layout.
export const isPersonal = process.env.BOARDWALKER_MODE === 'personal'
export const libraryOwnerId = '90b4db30-c809-4a80-b704-716b67955ebd'

if (isPersonal) {
  const database = new URL(process.env.DATABASE_URL || 'about:blank')
  if (
    process.env.APP_ENV !== 'local' ||
    !process.env.BOARDWALKER_DIR ||
    database.hostname !== '127.0.0.1' ||
    database.host !== '127.0.0.1:' + (process.env.BOARDWALKER_INTERNAL_PG_PORT || '55438') ||
    database.pathname !== '/boardwalker' ||
    database.search
  ) {
    throw new Error('Start the personal library with npm run personal')
  }
}
