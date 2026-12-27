import { existsSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseEnv } from 'node:util'
import { base, read, root, run } from './runtime.mjs'

const config = join(root, 'offsite.env')
const required = join(root, 'offsite-required')
const last = join(root, 'last-backup')
export function backupStatus() {
  return {
    offsiteConfigured: existsSync(config),
    offsiteRequired: existsSync(required),
    lastBackup: existsSync(last) ? read(last) : null,
  }
}
export function offsite(path) {
  if (!existsSync(config)) {
    if (existsSync(required))
      throw Error('Offsite backup configuration missing')
    console.warn('Local snapshot only. Offsite backup is not configured.')
    writeFileSync(last, path + ' (local only)')
    return
  }
  if (statSync(config).mode & 0o077)
    throw Error('Set offsite.env permissions to 600')
  const env = parseEnv(read(config))
  if (!env.RESTIC_REPOSITORY || !env.RESTIC_PASSWORD_FILE)
    throw Error('Missing Restic configuration')
  writeFileSync(required, '1')
  run('restic', ['backup', '--tag', 'boardwalker-internal', '.'], {
    cwd: path,
    env: { ...env, ...base },
  })
  writeFileSync(last, path + ' (Restic upload completed)')
}
