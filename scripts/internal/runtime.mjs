import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

process.umask(0o077)
export const root = join(homedir(), '.boardwalker-internal')
export const current = join(root, 'current')
export const base = {
  PATH: process.env.PATH.split(':')
    .filter((dir) => dir.startsWith('/') && !dir.endsWith('/node_modules/.bin'))
    .join(':'),
  HOME: homedir(),
  NEXT_TELEMETRY_DISABLED: '1',
}
export const token = () => randomBytes(32).toString('hex')
export const read = (path) => readFileSync(path, 'utf8').trim()
export const output = (cmd, args, options = {}) =>
  execFileSync(cmd, args, { encoding: 'utf8', env: base, ...options }).trim()

export function run(cmd, args, options = {}) {
  execFileSync(cmd, args, { stdio: 'inherit', env: base, ...options })
}

export function release(dir) {
  const id = read(join(dir, 'id'))
  if (!/^[a-f0-9]{16}$/.test(id)) throw Error('Invalid release id')
  return {
    dir,
    app: join(dir, 'app'),
    db: 'bw-internal-' + id,
    sha: read(join(dir, 'commit')),
  }
}

export function create(sha) {
  const id = token().slice(0, 16)
  const dir = join(root, 'releases', id)
  mkdirSync(dir)
  mkdirSync(join(dir, 'images'))
  for (const [file, value] of Object.entries({
    id,
    commit: sha,
    postgres: token(),
    cursor: token(),
  })) {
    writeFileSync(join(dir, file), value)
  }
  return release(dir)
}

// Each candidate has its own Docker volume, password and loopback-only port.
// Never recreate a missing database on startup.
export async function database(r, fresh = false) {
  if (fresh) {
    run(
      'docker',
      [
        'run',
        '-d',
        '--name',
        r.db,
        '-p',
        '127.0.0.1::5432',
        '-v',
        r.db + ':/var/lib/postgresql/data',
        '-e',
        'POSTGRES_DB=boardwalker',
        '-e',
        'POSTGRES_PASSWORD',
        'postgres:16-alpine',
      ],
      { env: { ...base, POSTGRES_PASSWORD: read(join(r.dir, 'postgres')) } }
    )
    r.provisioned = true
  } else {
    run('docker', ['start', r.db])
  }
  for (let i = 0; i < 60; i++) {
    try {
      output('docker', [
        'exec',
        r.db,
        'pg_isready',
        '-h',
        '127.0.0.1',
        '-U',
        'postgres',
        '-d',
        'boardwalker',
      ])
      const address = output('docker', ['port', r.db, '5432/tcp'])
      const port = /^127\.0\.0\.1:(\d+)$/.exec(address)?.[1]
      if (port) return environment(r, port)
    } catch {
      /* Postgres may still be initializing. */
    }
    await sleep(1000)
  }
  throw Error('Local Postgres failed to start')
}

function environment(r, port) {
  const url =
    'postgresql://postgres:' +
    read(join(r.dir, 'postgres')) +
    '@127.0.0.1:' +
    port +
    '/boardwalker'
  return {
    ...base,
    APP_ENV: 'local',
    BOARDWALKER_MODE: 'personal',
    BOARDWALKER_DIR: r.dir,
    BOARDWALKER_INTERNAL_PG_PORT: port,
    DATABASE_URL: url,
    DIRECT_URL: url,
    CURSOR_SECRET: read(join(r.dir, 'cursor')),
    NEXT_PUBLIC_SITE_URL: 'http://127.0.0.1:3000',
  }
}

export function npm(r, env, ...args) {
  run('npm', args, { cwd: r.app, env })
}

export function stage(r, env) {
  mkdirSync(r.app)
  const archive = join(r.dir, 'source.tar')
  run('git', ['archive', '--format=tar', '-o', archive, r.sha])
  run('tar', ['-xf', archive, '-C', r.app])
  if (!existsSync(join(r.app, 'scripts/internal/manage.mjs')))
    throw Error('Commit predates managed releases')
  npm(r, env, 'ci', '--no-audit', '--no-fund')
  npm(r, env, 'run', 'db:generate')
  npm(r, env, 'run', 'lint')
  npm(r, env, 'run', 'typecheck')
  const testUrl = new URL(env.DATABASE_URL)
  testUrl.pathname = '/release_tests'
  const tests = {
    ...base,
    APP_ENV: 'test',
    DATABASE_URL: testUrl.href,
    DIRECT_URL: testUrl.href,
  }
  run('docker', ['exec', r.db, 'createdb', '-U', 'postgres', 'release_tests'])
  npm(r, tests, 'run', 'db:migrate:deploy')
  npm(r, tests, 'run', 'test:unit')
  npm(r, tests, 'run', 'test:integration')
  run('docker', ['exec', r.db, 'dropdb', '-U', 'postgres', 'release_tests'])
  npm(r, env, 'run', 'build')
}

export function start(r, env, port) {
  return spawn(
    process.execPath,
    [
      'node_modules/next/dist/bin/next',
      'start',
      '--hostname',
      '127.0.0.1',
      '--port',
      String(port),
    ],
    { cwd: r.app, env, stdio: 'inherit' }
  )
}
