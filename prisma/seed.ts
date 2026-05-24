import { PrismaClient } from '@prisma/client'
import { createHmac } from 'crypto'

const prisma = new PrismaClient()

// Test User IDs
const TEST_USER_1_ID = '11111111-1111-4111-8111-111111111111'
const TEST_USER_2_ID = '22222222-2222-4222-8222-222222222222'

// Test API Keys
const TEST_API_KEY_1 = 'bwk_test_key_for_development_only_do_not_use_in_prod'
const TEST_API_KEY_2 = 'bwk_test_key_2_for_development_only'

function hashApiKey(key: string): string {
  const pepper = process.env.API_KEY_PEPPER || 'dev-pepper-not-for-production'
  return createHmac('sha256', pepper).update(key).digest('hex')
}

function getKeyPrefix(key: string): string {
  return key.slice(0, 12)
}

function validateDatabaseHost(): void {
  // Explicit opt-out for disposable dev Supabase / preview databases. Use
  // sparingly and only against databases you control; this still seeds known
  // test credentials so the data is recognizable as test fixtures.
  if (process.env.SEED_ALLOW_REMOTE === '1') {
    console.warn(
      'Seed safety guard bypassed via SEED_ALLOW_REMOTE=1. ' +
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
        `Seed script refused: DATABASE_URL host "${host}" is not a local/Docker host.\n` +
          `Allowed hosts: ${allowedHosts.join(', ')}\n` +
          `Set SEED_ALLOW_REMOTE=1 to bypass for disposable dev databases.\n` +
          `This safety guard prevents seeding known test credentials to remote databases.`
      )
    }
  } catch (e) {
    if (e instanceof Error && e.message.includes('Seed script refused')) {
      throw e
    }
    throw new Error(`Seed script refused: Invalid DATABASE_URL format`)
  }
}

async function main() {
  const appEnv = process.env.APP_ENV
  if (appEnv !== 'local' && appEnv !== 'test') {
    throw new Error(
      `Seed script is only allowed in APP_ENV=local or APP_ENV=test. Got: ${appEnv ?? 'undefined'}`
    )
  }

  // Validate database host is local
  validateDatabaseHost()

  console.log('Seeding database (users + auth only)...')

  // Seed two known test users with deterministic IDs so dev sessions and
  // integration tests can sign in without bootstrapping an account each time.
  // Boards, tiles, and media are intentionally NOT seeded — those are created
  // through the real app code paths (UI / API) so they get real UUIDs and
  // real backing storage.
  const user1 = await prisma.user.upsert({
    where: { id: TEST_USER_1_ID },
    update: {},
    create: {
      id: TEST_USER_1_ID,
      email: 'test@boardwalker.dev',
      username: 'testuser',
    },
  })
  console.log(`Created/updated user: ${user1.email}`)

  const user2 = await prisma.user.upsert({
    where: { id: TEST_USER_2_ID },
    update: {},
    create: {
      id: TEST_USER_2_ID,
      email: 'test2@boardwalker.dev',
      username: 'testuser2',
    },
  })
  console.log(`Created/updated user: ${user2.email}`)

  await prisma.allowedEmail.upsert({
    where: { email: 'test@boardwalker.dev' },
    update: {},
    create: {
      email: 'test@boardwalker.dev',
      note: 'Test user 1',
    },
  })

  await prisma.allowedEmail.upsert({
    where: { email: 'test2@boardwalker.dev' },
    update: {},
    create: {
      email: 'test2@boardwalker.dev',
      note: 'Test user 2',
    },
  })
  console.log('Created/updated allowed emails')

  const existingKey1 = await prisma.apiKey.findFirst({
    where: {
      user_id: TEST_USER_1_ID,
      key_prefix: getKeyPrefix(TEST_API_KEY_1),
    },
  })

  if (!existingKey1) {
    await prisma.apiKey.create({
      data: {
        user_id: TEST_USER_1_ID,
        key_prefix: getKeyPrefix(TEST_API_KEY_1),
        key_hash: hashApiKey(TEST_API_KEY_1),
        name: 'Test API Key 1',
      },
    })
    console.log(`Created API key for user 1: ${getKeyPrefix(TEST_API_KEY_1)}...`)
  } else {
    console.log('API key for user 1 already exists')
  }

  const existingKey2 = await prisma.apiKey.findFirst({
    where: {
      user_id: TEST_USER_2_ID,
      key_prefix: getKeyPrefix(TEST_API_KEY_2),
    },
  })

  if (!existingKey2) {
    await prisma.apiKey.create({
      data: {
        user_id: TEST_USER_2_ID,
        key_prefix: getKeyPrefix(TEST_API_KEY_2),
        key_hash: hashApiKey(TEST_API_KEY_2),
        name: 'Test API Key 2',
      },
    })
    console.log(`Created API key for user 2: ${getKeyPrefix(TEST_API_KEY_2)}...`)
  } else {
    console.log('API key for user 2 already exists')
  }

  console.log('Seed completed successfully!')
}

main()
  .catch((e) => {
    console.error('Seed failed:', e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
