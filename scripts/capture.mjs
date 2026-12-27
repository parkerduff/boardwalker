import { realpath, stat, readFile } from 'node:fs/promises'
import { basename, isAbsolute, relative, resolve, sep } from 'node:path'
import { z } from 'zod'

const local = 'http://127.0.0.1:3000'
const origin = new URL(process.env.BOARDWALKER_URL || local)
const key = process.env.BOARDWALKER_API_KEY
const folder = process.env.BOARDWALKER_IMAGE_DIR
const maxBytes = 50 * 1024 * 1024

if (origin.href !== origin.origin + '/' || (origin.origin !== local && origin.protocol !== 'https:')) {
  throw new Error('Use the HTTPS origin of your account or http://127.0.0.1:3000 for Personal.')
}
if (origin.origin !== local && !key) throw new Error('Set BOARDWALKER_API_KEY for your hosted account.')

async function request(path, body) {
  const headers = new Headers()
  if (origin.origin !== local) headers.set('Authorization', 'Bearer ' + key)
  if (typeof body === 'string') headers.set('Content-Type', 'application/json')
  const response = await fetch(new URL(path, origin), {
    method: body ? 'POST' : 'GET',
    body,
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(90000),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !Array.isArray(result?.data)) {
    throw new Error(result?.error?.message || 'Unexpected Boardwalker response (' + response.status + ')')
  }
  return result
}

async function listBoards(query = '') {
  const params = new URLSearchParams({ filter: 'owned', pageSize: '100' })
  const boards = []
  do {
    const page = await request('/api/boards?' + params)
    for (const { id, name, visibility } of page.data) {
      if (name.toLowerCase().includes(query.toLowerCase())) boards.push({ id, name, visibility })
    }
    if (!page.next_cursor) break
    params.set('cursor', page.next_cursor)
  } while (true)
  return boards
}

async function destination(board) {
  if (z.string().uuid().safeParse(board).success) return board
  const matches = (await listBoards(board)).filter(item => item.name.toLowerCase() === board.toLowerCase())
  if (matches.length !== 1) {
    throw new Error(matches.length ? 'Multiple matching boards. Choose an ID from list_boards.' : 'Board not found. Check list_boards.')
  }
  return matches[0].id
}

async function localImage(path, restrictFolder) {
  const root = restrictFolder ? await realpath(folder) : process.cwd()
  const file = await realpath(resolve(root, path))
  const name = relative(root, file)
  if (restrictFolder && (isAbsolute(name) || name === '..' || name.startsWith('..' + sep))) {
    throw new Error('Choose a file inside BOARDWALKER_IMAGE_DIR.')
  }
  const info = await stat(file)
  if (!info.isFile() || info.size > maxBytes) throw new Error('Choose a regular image file up to 50 MiB.')
  return readFile(file)
}

async function save({ board, url, file, base64, title, source_url, product_url }, restrictFolder = true) {
  if ([url, file, base64].filter(Boolean).length !== 1) throw new Error('Provide exactly one image input.')
  if (url && (title || source_url)) throw new Error('Title and source_url apply to uploads only.')
  const boardId = await destination(board)
  let result
  if (url) {
    result = await request('/api/tiles', JSON.stringify({ url, product_url, board_id: boardId }))
  } else {
    const bytes = file ? await localImage(file, restrictFolder) : Buffer.from(base64, 'base64')
    if (!bytes.length || bytes.length > maxBytes) throw new Error('Choose an image up to 50 MiB.')
    const form = new FormData()
    form.set('board_id', boardId)
    form.set('file', new Blob([bytes]), file ? basename(file) : 'image')
    if (title) form.set('title', title)
    if (product_url) form.set('product_url', product_url)
    if (source_url) form.set('source_url', source_url)
    result = await request('/api/tiles', form)
  }
  if (!result.data.length) throw new Error('No tile returned. Check the board before retrying.')
  return {
    board_id: boardId,
    board_url: new URL('/boards/' + boardId, origin).href,
    tiles: result.data.map(({ id }) => ({ id, url: new URL('/tiles/' + id, origin).href })),
  }
}

function tool(handler) {
  return async args => {
    try {
      const result = await handler(args)
      return { content: [{ type: 'text', text: JSON.stringify(result) }] }
    } catch (error) {
      return { isError: true, content: [{ type: 'text', text: error.message }] }
    }
  }
}

async function startServer() {
  const { McpServer } = await import('@modelcontextprotocol/sdk/server/mcp.js')
  const { StdioServerTransport } = await import('@modelcontextprotocol/sdk/server/stdio.js')
  const server = new McpServer({ name: 'boardwalker', version: '1.0.0' })
  server.registerTool('list_boards', {
    description: 'Find writable Boardwalker boards by optional name substring. Returns IDs, names and visibility.',
    inputSchema: { query: z.string().trim().optional() },
    annotations: { readOnlyHint: true },
  }, tool(({ query }) => listBoards(query)))

  const webUrl = z.string().url().regex(/^https?:\/\//i)
  server.registerTool('save_image', {
    description: 'Save one image to an existing owned board. Supply exactly one image input. Use the exact board name or ID. Returns links to the saved tile and board. Check before retrying a failed write.',
    inputSchema: {
      board: z.string().trim().min(1).describe('Exact board name or UUID from list_boards'),
      url: webUrl.optional().describe('Public image or webpage URL for Boardwalker to import'),
      base64: z.string().max(4 * Math.ceil(maxBytes / 3)).base64().optional().describe('Raw base64 image bytes without a data URI prefix'),
      ...(folder ? { file: z.string().min(1).optional().describe('Image path inside the configured Boardwalker image folder') } : {}),
      title: z.string().optional().describe('Optional title for a file or base64 upload'),
      product_url: webUrl.optional().describe('Retailer product link, separate from the original source'),
      source_url: webUrl.optional().describe('Original attribution URL for a file or base64 upload'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  }, tool(save))
  await server.connect(new StdioServerTransport())
}

async function run() {
  const [command, board, input, product_url] = process.argv.slice(2)
  if (command === 'mcp') return startServer()
  if (command === 'boards') return console.log(JSON.stringify(await listBoards(board)))
  if (command !== 'save' || !board?.trim() || !input) {
    throw new Error('Usage: capture.mjs boards [query] | save <board name or ID> <file, URL or - for base64 stdin> [product URL]')
  }
  let image
  if (input === '-') {
    let base64 = ''
    for await (const chunk of process.stdin) {
      base64 += chunk.toString().replace(/\s/g, '')
      if (base64.length > 4 * Math.ceil(maxBytes / 3)) throw new Error('Image exceeds 50 MiB.')
    }
    image = { base64: z.string().base64().parse(base64) }
  } else {
    image = /^https?:\/\//i.test(input) ? { url: input } : { file: input }
  }
  console.log(JSON.stringify(await save({ board: board.trim(), product_url, ...image }, false)))
}

run().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
