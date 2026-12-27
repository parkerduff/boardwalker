import { isPersonal } from '@/lib/personal'
export type { StorageAdapter, UploadResult } from './storage'
export type {
  AuthAdapter,
  AuthUser,
  AuthSession,
  SignInResult,
  SignUpResult,
} from './auth'

export { InMemoryStorageAdapter } from './storage-memory'
export { MockAuthAdapter } from './auth-mock'
export { SupabaseStorageAdapter } from './storage-supabase'
export { SupabaseAuthAdapter } from './auth-supabase'

import { LocalStorageAdapter } from './storage-local'
import type { StorageAdapter } from './storage'
import { InMemoryStorageAdapter } from './storage-memory'
import { SupabaseStorageAdapter } from './storage-supabase'

let storageAdapterInstance: StorageAdapter | null = null

export function getStorageAdapter(): StorageAdapter {
  if (storageAdapterInstance) {
    return storageAdapterInstance
  }

  const appEnv = process.env.APP_ENV
  const useInMemory = appEnv === 'test' || process.env.USE_MEMORY_STORAGE === 'true'

  if (isPersonal) {
    storageAdapterInstance = new LocalStorageAdapter(process.env.BOARDWALKER_DIR!)
  } else if (useInMemory) {
    storageAdapterInstance = new InMemoryStorageAdapter()
  } else {
    const supabaseUrl = process.env.SUPABASE_URL
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

    if (!supabaseUrl || !supabaseServiceKey) {
      throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for SupabaseStorageAdapter')
    }

    storageAdapterInstance = new SupabaseStorageAdapter(supabaseUrl, supabaseServiceKey)
  }

  return storageAdapterInstance
}

export function setStorageAdapter(adapter: StorageAdapter): void {
  storageAdapterInstance = adapter
}

export function resetStorageAdapter(): void {
  storageAdapterInstance = null
}
