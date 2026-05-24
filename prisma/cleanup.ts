/**
 * One-off cleanup: wipe every data table (preserves schema) and reseed users.
 *
 * Use when migrations cannot be applied (e.g., direct-port unreachable through
 * Supabase pooler) but the runtime client connection still works. Run with:
 *
 *   SEED_ALLOW_REMOTE=1 npx tsx prisma/cleanup.ts
 *
 * After running, only the two seeded test users + their AllowedEmail + ApiKey
 * remain. Boards, tiles, media assets, bookmarks, share links, etc. are gone.
 */

import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

function validateDatabaseHost(): void {
  if (process.env.SEED_ALLOW_REMOTE === '1') {
    console.warn(
      'Cleanup safety guard bypassed via SEED_ALLOW_REMOTE=1. ' +
        'Make sure this is a disposable database; never run against production.'
    )
    return
  }

  const dbUrl = process.env.DATABASE_URL || ''
  const allowedHosts = ['localhost', '127.0.0.1', 'host.docker.internal', 'db', 'postgres']
  try {
    const url = new URL(dbUrl)
    const host = url.hostname.toLowerCase()
    const isAllowed = allowedHosts.some(
      (allowed) => host === allowed || host.endsWith(`.${allowed}`)
    )
    if (!isAllowed) {
      throw new Error(
        `Cleanup script refused: DATABASE_URL host "${host}" is not a local/Docker host. ` +
          `Set SEED_ALLOW_REMOTE=1 to bypass for disposable dev databases.`
      )
    }
  } catch (e) {
    if (e instanceof Error && e.message.includes('Cleanup script refused')) {
      throw e
    }
    throw new Error(`Cleanup script refused: Invalid DATABASE_URL format`)
  }
}

async function main() {
  const appEnv = process.env.APP_ENV
  if (appEnv !== 'local' && appEnv !== 'test') {
    throw new Error(
      `Cleanup script is only allowed in APP_ENV=local or APP_ENV=test. Got: ${appEnv ?? 'undefined'}`
    )
  }
  validateDatabaseHost()

  console.log('Truncating all data tables (preserving schema)...')

  // TRUNCATE ... RESTART IDENTITY CASCADE wipes every table in one statement,
  // honoring foreign keys. We list explicitly to fail loudly if a table is
  // missing (rather than silently leaving stale rows behind).
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      "TileBookmark",
      "BoardBookmark",
      "UserBookmark",
      "BoardViewer",
      "BoardShareLink",
      "BoardTile",
      "TileMedia",
      "Tile",
      "MediaAsset",
      "Board",
      "ApiKey",
      "AllowedEmail",
      "User"
    RESTART IDENTITY CASCADE;
  `)

  console.log('Truncate complete. Run `npm run db:seed` (with SEED_ALLOW_REMOTE=1 if remote) to reseed users.')
}

main()
  .catch((e) => {
    console.error('Cleanup failed:', e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
