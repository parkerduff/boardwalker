import {
  existsSync,
  readFileSync,
  realpathSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { createServer } from 'node:net'
import { get } from 'node:http'
import { once } from 'node:events'
import { uptime } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { current, database, release, root, start } from './runtime.mjs'

const maintenance = join(root, 'maintenance')
const running = join(root, 'serving')
export const port = Number(process.env.BW_INTERNAL_HTTP_PORT || 3000)

// A power cut or forced quit leaves its lock file behind. Clear it once the
// owner is gone, so the service can start again without manual cleanup.
function held(path) {
  let owner, written
  try {
    owner = readFileSync(path, 'utf8')
    written = statSync(path).mtimeMs
  } catch (err) {
    if (err.code === 'ENOENT') return false
    throw err
  }
  // After a restart, another process may have the same PID.
  if (written > Date.now() - uptime() * 1000) {
    if (!/^\d+$/.test(owner)) return true
    try {
      process.kill(Number(owner), 0)
      return true
    } catch (err) {
      if (err.code !== 'ESRCH') return true
    }
  }
  if (readFileSync(path, 'utf8') !== owner) return true
  unlinkSync(path)
  console.warn('Cleared a lock left by an interrupted run:', path)
  return false
}

export async function locked(name, fn) {
  const path = join(root, name)
  if (held(path))
    throw Error('Another Boardwalker command is running. Lock: ' + path)
  writeFileSync(path, String(process.pid), { flag: 'wx' })
  try {
    return await fn()
  } finally {
    unlinkSync(path)
  }
}

export async function paused(fn) {
  return locked('maintenance', async () => {
    for (let i = 0; i < 120 && held(running); i++) await sleep(500)
    if (held(running)) throw Error('Server did not stop. Refusing to snapshot.')
    // A server that outlived its supervisor could still be writing.
    try {
      await availablePort(port)
    } catch (err) {
      if (err.code !== 'EADDRINUSE') throw err
      throw Error('Stop the program using port ' + port + ' and try again.')
    }
    return fn()
  })
}

async function stop(child) {
  if (child.exitCode !== null || child.signalCode) return
  const exited = once(child, 'exit')
  child.kill('SIGTERM')
  await exited
}

export async function serve() {
  while (held(maintenance)) await sleep(1000)
  await locked('serving', async () => {
    if (existsSync(maintenance)) return
    const r = release(realpathSync(current))
    const env = await database(r)
    if (existsSync(maintenance)) return
    const child = start(r, env, port)
    const shutdown = () => {
      child.kill('SIGTERM')
    }
    process.on('SIGTERM', shutdown)
    process.on('SIGINT', shutdown)
    const timer = setInterval(() => {
      if (existsSync(maintenance)) {
        clearInterval(timer)
        shutdown()
      }
    }, 500)
    try {
      const [code] = await once(child, 'exit')
      if (code && !existsSync(maintenance))
        throw Error('App exited with status ' + code)
    } finally {
      clearInterval(timer)
    }
  })
}

function request(port, path) {
  return new Promise((resolve, reject) => {
    const req = get(
      {
        hostname: '127.0.0.1',
        port,
        path,
        headers: { Host: '127.0.0.1:3000' },
      },
      (res) => {
        const chunks = []
        res.on('data', (chunk) => chunks.push(chunk))
        res.on('error', reject)
        res.on('end', () => {
          if (res.statusCode !== 200)
            reject(Error(path + ' returned ' + res.statusCode))
          else resolve(Buffer.concat(chunks))
        })
      }
    )
    req.setTimeout(15000, () => req.destroy(Error('Health check timeout')))
    req.on('error', reject)
  })
}

async function availablePort(number) {
  const socket = createServer()
  socket.listen(number, '127.0.0.1')
  await once(socket, 'listening')
  const address = socket.address()
  socket.close()
  await once(socket, 'close')
  return address.port
}

export async function ready() {
  for (let i = 0; i < 120; i++) {
    try {
      return await request(port, '/dashboard')
    } catch (err) {
      if (err.code !== 'ECONNREFUSED') throw err
    }
    await sleep(500)
  }
  throw Error('Boardwalker did not start. Check serve.log in ' + root)
}

export async function probe(r, env, sample) {
  // Use a private candidate port. The normal browser host stays fixed in middleware.
  await availablePort(port)
  const testPort = await availablePort(0)
  const child = start(r, env, testPort)
  try {
    for (let i = 0; i < 60; i++) {
      await sleep(500)
      if (child.exitCode !== null || child.signalCode)
        throw Error('Candidate exited')
      try {
        const html = (await request(testPort, '/dashboard')).toString()
        if (
          !html.includes('Library images') ||
          /<script[^>]*>(?:\$RX=|\$RX\()/.test(html) ||
          html.includes('<!--$!--><template data-dgst=')
        ) {
          throw Error('Failed to render dashboard')
        }
        const boards = JSON.parse(
          await request(testPort, '/api/boards?pageSize=1')
        )
        if (!boards || boards.error) throw Error('Board read failed')
        if (
          sample &&
          !(
            await request(
              testPort,
              '/api/library?image=' + encodeURIComponent(sample)
            )
          ).length
        )
          throw Error('Image read failed')
        if (child.exitCode !== null || child.signalCode)
          throw Error('Candidate stopped')
        return
      } catch (err) {
        if (err.code !== 'ECONNREFUSED') throw err
      }
    }
    throw Error('Candidate timed out')
  } finally {
    await stop(child)
  }
}
