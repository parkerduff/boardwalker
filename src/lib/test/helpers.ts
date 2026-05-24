import { createHmac } from 'crypto'
import { db } from '@/lib/db/client'

// Test User IDs
export const TEST_USER_1_ID = '11111111-1111-4111-8111-111111111111'
export const TEST_USER_2_ID = '22222222-2222-4222-8222-222222222222'

// Test API Keys
export const TEST_API_KEY_1 = 'bwk_test_key_for_development_only_do_not_use_in_prod'
export const TEST_API_KEY_2 = 'bwk_test_key_2_for_development_only'

// Test Board IDs
export const PUBLIC_BOARD_ID = '33333333-3333-4333-8333-333333333331'
export const PRIVATE_BOARD_ID = '33333333-3333-4333-8333-333333333332'
export const LINK_SHARED_BOARD_ID = '33333333-3333-4333-8333-333333333333'
export const USER_2_BOARD_ID = '33333333-3333-4333-8333-333333333334'

// Test Share Link
export const SHARE_LINK_1_ID = '44444444-4444-4444-8444-444444444441'
export const TEST_SHARE_TOKEN = 'bws_test_share_token_for_dev_only'

// Test Tile IDs
export const TILE_1_ID = '55555555-5555-4555-8555-555555555551'
export const TILE_2_ID = '55555555-5555-4555-8555-555555555552'
export const TILE_3_ID = '55555555-5555-4555-8555-555555555553'
export const TILE_4_ID = '55555555-5555-4555-8555-555555555554'
export const TILE_5_ID = '55555555-5555-4555-8555-555555555555'

// Test Cron Secret
export const TEST_CRON_SECRET = 'test-cron-secret-for-dev'

export function getTestUserId(userNumber: 1 | 2 = 1): string {
  return userNumber === 1 ? TEST_USER_1_ID : TEST_USER_2_ID
}

export function getTestApiKey(userNumber: 1 | 2 = 1): string {
  return userNumber === 1 ? TEST_API_KEY_1 : TEST_API_KEY_2
}

export function hashApiKey(key: string): string {
  const pepper = process.env.API_KEY_PEPPER || 'dev-pepper-not-for-production'
  return createHmac('sha256', pepper).update(key).digest('hex')
}

export function getKeyPrefix(key: string): string {
  return key.slice(0, 12)
}

export function hashShareToken(token: string): string {
  const pepper = process.env.SHARE_TOKEN_PEPPER || 'dev-share-pepper-not-for-production'
  return createHmac('sha256', pepper).update(token).digest('hex')
}

export function getTokenPrefix(token: string): string {
  // Share tokens are bws_ + 8 chars for prefix lookup
  return token.slice(4, 12)
}

export async function resetTestData(): Promise<void> {
  const appEnv = process.env.APP_ENV
  if (appEnv !== 'local' && appEnv !== 'test') {
    throw new Error(
      `resetTestData() is only allowed in APP_ENV=local or APP_ENV=test. Got: ${appEnv ?? 'undefined'}`
    )
  }

  await db.$transaction([
    db.tileBookmark.deleteMany({}),
    db.boardBookmark.deleteMany({}),
    db.userBookmark.deleteMany({}),
    db.boardViewer.deleteMany({}),
    db.boardShareLink.deleteMany({}),
    db.boardTile.deleteMany({}),
    db.tile.deleteMany({}),
    db.board.deleteMany({}),
    db.apiKey.deleteMany({}),
    db.allowedEmail.deleteMany({}),
    db.user.deleteMany({}),
  ])

  await db.user.createMany({
    data: [
      { id: TEST_USER_1_ID, email: 'test@boardwalker.dev', username: 'testuser' },
      { id: TEST_USER_2_ID, email: 'test2@boardwalker.dev', username: 'testuser2' },
    ],
  })

  await db.allowedEmail.createMany({
    data: [
      { email: 'test@boardwalker.dev', note: 'Test user 1' },
      { email: 'test2@boardwalker.dev', note: 'Test user 2' },
    ],
  })

  await db.apiKey.createMany({
    data: [
      {
        user_id: TEST_USER_1_ID,
        key_prefix: getKeyPrefix(TEST_API_KEY_1),
        key_hash: hashApiKey(TEST_API_KEY_1),
        name: 'Test API Key 1',
      },
      {
        user_id: TEST_USER_2_ID,
        key_prefix: getKeyPrefix(TEST_API_KEY_2),
        key_hash: hashApiKey(TEST_API_KEY_2),
        name: 'Test API Key 2',
      },
    ],
  })
}

export function createTestRequest(
  url: string,
  options?: {
    method?: string
    apiKey?: string
    body?: unknown
    headers?: Record<string, string>
  }
): Request {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...options?.headers,
  }

  if (options?.apiKey) {
    headers['Authorization'] = `Bearer ${options.apiKey}`
  }

  return new Request(url, {
    method: options?.method ?? 'GET',
    headers,
    body: options?.body ? JSON.stringify(options.body) : undefined,
  })
}

export async function getTestUser(userNumber: 1 | 2 = 1) {
  const userId = getTestUserId(userNumber)
  return db.user.findUnique({ where: { id: userId } })
}
