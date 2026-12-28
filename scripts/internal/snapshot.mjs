import { createHash } from 'node:crypto'
import {
  closeSync,
  constants,
  cpSync,
  createReadStream,
  mkdirSync,
  openSync,
  readdirSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { output, read, root, run, token } from './runtime.mjs'

const copy = (src, dest) =>
  cpSync(src, dest, { recursive: true, mode: constants.COPYFILE_FICLONE })
async function hash(path) {
  const digest = createHash('sha256')
  for await (const chunk of createReadStream(path)) digest.update(chunk)
  return digest.digest('hex')
}

async function inventory(dir, prefix = 'images', files = {}) {
  for (const entry of readdirSync(join(dir, prefix), { withFileTypes: true })) {
    const path = join(prefix, entry.name)
    if (entry.isDirectory()) await inventory(dir, path, files)
    else if (entry.isFile()) files[path] = await hash(join(dir, path))
    else throw Error('Unexpected file type in library')
  }
  return files
}

function sql(r, query) {
  return output(
    'docker',
    [
      'exec',
      r.db,
      'psql',
      '-XAt',
      '-v',
      'ON_ERROR_STOP=1',
      '-U',
      'postgres',
      '-d',
      'boardwalker',
      '-c',
      query,
    ],
    { maxBuffer: 256 * 1024 * 1024 }
  )
}

function counts(r) {
  return sql(
    r,
    'SELECT (SELECT count(*) FROM "Board"), (SELECT count(*) FROM "Tile"), (SELECT count(*) FROM "BoardTile"), (SELECT count(*) FROM "MediaAsset"), (SELECT count(*) FROM "TileMedia")'
  )
}

export function checkLibrary(r, expected) {
  if (expected && expected !== counts(r))
    throw Error('Restored library counts differ')
  const rows = sql(
    r,
    'SELECT json_build_array(image_sizes, bytes_original, bytes_thumbnail, bytes_display) FROM "MediaAsset" WHERE NOT purge_pending'
  )
  if (!rows) return
  let sample
  for (const row of rows.split('\n')) {
    const [paths, original, thumbnail, display] = JSON.parse(row)
    for (const [key, bytes] of Object.entries({
      original,
      thumbnail,
      display,
    })) {
      if (key === 'display' && bytes == null) continue
      const path = paths[key]
      if (
        !/^[a-f0-9-]{36}\/[a-f0-9-]{36}\/(original|thumbnail|display)\.(jpg|gif|png|webp)$/.test(
          path
        ) ||
        statSync(join(r.dir, 'images', path)).size !== bytes
      )
        throw Error('Missing or truncated image variant')
    }
    sample ??= paths.thumbnail
  }
  return sample
}

export async function snapshot(r) {
  const name =
    new Date().toISOString().replaceAll(':', '-') + '-' + token().slice(0, 8)
  const path = join(root, 'backups', name)
  const temp = path + '.partial'
  mkdirSync(temp)
  const dump = join(temp, 'library.dump')
  const fd = openSync(dump, 'wx')
  try {
    run(
      'docker',
      ['exec', r.db, 'pg_dump', '-U', 'postgres', '-Fc', 'boardwalker'],
      { stdio: ['ignore', fd, 'inherit'] }
    )
  } finally {
    closeSync(fd)
  }
  const manifest = {
    commit: r.sha,
    counts: counts(r),
    dump: await hash(dump),
    files: await inventory(r.dir),
  }
  copy(join(r.dir, 'images'), join(temp, 'images'))
  writeFileSync(join(temp, 'manifest.json'), JSON.stringify(manifest))
  await verify(temp)
  renameSync(temp, path)
  console.log('Snapshot:', path)
  return path
}

export async function verify(path) {
  const manifest = JSON.parse(read(join(path, 'manifest.json')))
  if ((await hash(join(path, 'library.dump'))) !== manifest.dump)
    throw Error('Database dump checksum failed')
  const files = await inventory(path)
  if (
    Object.keys(files).length !== Object.keys(manifest.files).length ||
    Object.keys(files).some((file) => files[file] !== manifest.files[file])
  )
    throw Error('Image checksum failed')
  if (
    !/^[a-f0-9]{40}$/.test(manifest.commit) ||
    !/^\d+(\|\d+){4}$/.test(manifest.counts)
  )
    throw Error('Invalid snapshot metadata')
  return manifest
}

export async function restore(r, path) {
  const { counts: expected } = await verify(path)
  const fd = openSync(join(path, 'library.dump'), 'r')
  try {
    run(
      'docker',
      [
        'exec',
        '-i',
        r.db,
        'pg_restore',
        '--exit-on-error',
        '--no-owner',
        '-U',
        'postgres',
        '-d',
        'boardwalker',
      ],
      { stdio: [fd, 'inherit', 'inherit'] }
    )
  } finally {
    closeSync(fd)
  }
  copy(join(path, 'images'), join(r.dir, 'images'))
  checkLibrary(r, expected)
  return expected
}

// Prisma deploy does not enforce an immutable migration history on its own.
export async function checkHistory(r) {
  const rows = sql(
    r,
    'SELECT migration_name, checksum FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL'
  )
  if (!rows) throw Error('Missing migration history')
  for (const row of rows.split('\n')) {
    const [name, checksum] = row.split('|')
    if (
      !/^[a-zA-Z0-9_-]+$/.test(name) ||
      (await hash(join(r.app, 'prisma/migrations', name, 'migration.sql'))) !==
        checksum
    ) {
      throw Error('Changed migration: ' + name)
    }
  }
}
