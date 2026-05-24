import { z } from 'zod'

const appEnvSchema = z.enum(['local', 'test', 'preview', 'staging', 'production'])

export type AppEnv = z.infer<typeof appEnvSchema>

function getAppEnv(): AppEnv {
  const raw = process.env.APP_ENV
  const parsed = appEnvSchema.safeParse(raw)
  if (!parsed.success) {
    throw new Error(
      `APP_ENV must be one of: local, test, preview, staging, production. Got: ${raw ?? 'undefined'}`
    )
  }
  return parsed.data
}

export const APP_ENV = getAppEnv()
export const IS_LOCAL_OR_TEST = APP_ENV === 'local' || APP_ENV === 'test'
export const IS_PRODUCTION = APP_ENV === 'production'

function validateTestAuthBypassConfig() {
  const bypassEnabled = process.env.ENABLE_TEST_AUTH_BYPASS === 'true'
  const testUserIdSet = !!process.env.TEST_USER_ID

  if (!IS_LOCAL_OR_TEST && (bypassEnabled || testUserIdSet)) {
    throw new Error(
      `Test auth bypass is configured but APP_ENV=${APP_ENV}. ` +
        `ENABLE_TEST_AUTH_BYPASS and TEST_USER_ID are only allowed when APP_ENV is 'local' or 'test'. ` +
        `Server refusing to start.`
    )
  }
}

validateTestAuthBypassConfig()

export const env = {
  APP_ENV,
  IS_LOCAL_OR_TEST,
  IS_PRODUCTION,

  SUPABASE_URL: process.env.SUPABASE_URL ?? '',
  SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY ?? '',
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',

  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL ?? '',

  DATABASE_URL: process.env.DATABASE_URL ?? '',

  ENABLE_TEST_AUTH_BYPASS: process.env.ENABLE_TEST_AUTH_BYPASS === 'true',
  TEST_USER_ID: process.env.TEST_USER_ID ?? '',

  API_KEY_PEPPER: process.env.API_KEY_PEPPER ?? '',
  SHARE_TOKEN_PEPPER: process.env.SHARE_TOKEN_PEPPER ?? '',
  CURSOR_SECRET: process.env.CURSOR_SECRET ?? '',
  CRON_SECRET: process.env.CRON_SECRET ?? '',

  UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL ?? '',
  UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN ?? '',

  INVITE_ONLY: (() => {
    const flag = process.env.INVITE_ONLY
    if (flag === 'true') return true
    if (flag === 'false') return false
    return IS_PRODUCTION
  })(),

  STORAGE_LIMIT_BYTES: BigInt(
    process.env.STORAGE_LIMIT_BYTES ?? String(100n * 1024n * 1024n * 1024n)
  ),
}

export function isInviteOnlyEnabled(): boolean {
  return env.INVITE_ONLY
}

export function isTestAuthBypassEnabled(): boolean {
  return env.IS_LOCAL_OR_TEST && env.ENABLE_TEST_AUTH_BYPASS && !!env.TEST_USER_ID
}
