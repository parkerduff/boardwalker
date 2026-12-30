import {
  existsSync,
  mkdirSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import {
  create,
  current,
  database,
  npm,
  output,
  release,
  root,
  run,
  stage,
} from './runtime.mjs'
import { locked, paused, probe, serve } from './service.mjs'
import { enable } from './launchd.mjs'
import { update } from './update.mjs'
import { offsite, backupStatus } from './offsite.mjs'
import {
  checkHistory,
  checkLibrary,
  restore,
  snapshot,
  verify,
} from './snapshot.mjs'

const [command, revision, source, option] = process.argv.slice(2)
for (const dir of ['backups', 'releases'])
  mkdirSync(join(root, dir), { recursive: true })
const active = () => release(realpathSync(current))

async function backup(r) {
  await database(r)
  if (command !== 'recover') checkLibrary(r)
  return snapshot(r)
}

async function deploy() {
  if (!/^[a-f0-9]{7,40}$/.test(revision))
    throw Error('Specify a Git commit hash')
  const sha = output('git', ['rev-parse', '--verify', revision + '^{commit}'])
  const previous = existsSync(current) ? active() : undefined
  if (command === 'install' && previous)
    throw Error('Already installed. Use deploy.')
  if (command !== 'install' && !previous) throw Error('Use install first')
  if (source && command === 'deploy')
    throw Error('Use recover to select a saved snapshot')
  if (command === 'recover' && !source)
    throw Error('Specify a snapshot directory')
  const offline = command === 'recover' && option === '--offline'
  if (option && !offline) throw Error('Unknown option')
  if (source) await verify(resolve(source))
  if (offline)
    console.warn(
      'Offline recovery skips the pre-recovery snapshot and preserves the previous release in place.'
    )
  const r = create(sha)
  let promoted = false
  try {
    const env = await database(r, true)
    stage(r, env)
    await paused(async () => {
      const saved = previous && !offline && (await backup(previous))
      const path = source ? resolve(source) : saved
      const counts = path && (await restore(r, path))
      if (path) await checkHistory(r)
      if (saved) offsite(saved)
      npm(r, env, 'run', 'db:migrate:deploy')
      await checkHistory(r)
      const sample = checkLibrary(r, counts)
      await probe(r, env, sample)
      const pointer = join(root, 'next-' + r.db)
      symlinkSync(r.dir, pointer)
      renameSync(pointer, current)
      promoted = true
      console.log('Activated', sha)
    })
    if (previous && !offline) run('docker', ['stop', previous.db])
  } finally {
    if (!promoted) {
      console.error(
        'Release failed before activation. Current library preserved.'
      )
      discard(r)
    }
  }
}

function discard(r) {
  if (existsSync(current) && realpathSync(current) === r.dir)
    throw Error('Cannot discard the active library')
  if (r.provisioned) {
    run('docker', ['rm', '-f', r.db])
    run('docker', ['volume', 'rm', r.db])
  }
  rmSync(r.dir, { recursive: true })
}

async function drill(path) {
  const manifest = await verify(path)
  const r = create(manifest.commit)
  try {
    await database(r, true)
    await restore(r, path)
    console.log('Restore verified:', path)
  } finally {
    discard(r)
  }
}

async function main() {
  switch (command) {
    case 'update':
      return update(existsSync(current) ? active() : undefined)
    case 'enable':
      active()
      return locked('operation', enable)
    case 'serve':
      return serve()
    case 'status':
      return console.log({ ...active(), ...backupStatus() })
    case 'install':
    case 'deploy':
    case 'recover':
      return locked('operation', deploy)
    case 'backup':
      return locked('operation', async () => {
        const path = await paused(() => backup(active()))
        await drill(path)
        offsite(path)
      })
    case 'verify':
      return locked('operation', () => drill(resolve(revision)))
    default:
      throw Error(
        'Use update, enable, install <sha> [snapshot], deploy <sha>, recover <sha> <snapshot> [--offline], serve, status, backup or verify <snapshot>'
      )
  }
}
main().catch((err) => {
  console.error(err.message)
  process.exitCode = 1
})
