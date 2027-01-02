// Check who can see and change what, by asking as several people on the list.
//   node deploy/check-sharing.mjs <port> <https origin> <owner> <second person> <third person> <photo file> [another photo]
// It creates boards and photos, so run it only on a test library. Use photos that are
// not in it yet: a photo someone can already see on another board stays visible.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { request } from 'node:http'

const word = 'Zebra' + Date.now().toString(36)
const [port, origin, owner, partner, kid, ...photos] = process.argv.slice(2)

async function ask(login, path, { method = 'GET', json, form, headers = {} } = {}) {
  const body = form ? new Request(origin, { method: 'POST', body: form }) : null
  const payload = json ? JSON.stringify(json) : body && Buffer.from(await body.arrayBuffer())
  return new Promise((resolve, reject) => {
    const req = request({
      host: '127.0.0.1', port, path, method,
      headers: {
        Host: new URL(origin).host,
        ...(login && { 'Tailscale-User-Login': login }),
        ...(json && { 'Content-Type': 'application/json' }),
        ...(body && { 'Content-Type': body.headers.get('content-type') }),
        ...(payload && { 'Content-Length': Buffer.byteLength(payload) }),
        ...headers,
      },
    }, async (res) => {
      const chunks = []
      for await (const chunk of res) chunks.push(chunk)
      const text = Buffer.concat(chunks).toString()
      resolve({ status: res.statusCode, text, get data() { return JSON.parse(text).data } })
    })
    req.on('error', reject)
    req.end(payload ?? undefined)
  })
}

let checks = 0
// Saving to a board that is missing or closed is a 400, like any other bad choice of board.
const refused = [400, 404]
async function expect(status, what, login, path, options) {
  const result = await ask(login, path, options)
  // Pages stream, so "not found" can arrive after a 200. Judge them by what they show.
  if (/^\/(boards|tiles|b)\//.test(path) && result.status === 200) {
    const shows = result.text.includes(word)
    const missing = result.text.includes('NEXT_HTTP_ERROR_FALLBACK;404')
    assert.deepEqual([shows, missing], [status === 200, status === 404], `${what}: GET ${path} shows the wrong page`)
    checks++
    return result
  }
  assert.ok([status].flat().includes(result.status), `${what}: ${options?.method ?? 'GET'} ${path} gave ${result.status} ${result.text.slice(0, 200)}`)
  checks++
  return result
}
function check(value, what) {
  assert.ok(value, what)
  checks++
}
const post = (json) => ({ method: 'POST', json })
const patch = (json) => ({ method: 'PATCH', json })
const remove = { method: 'DELETE' }
async function upload(board, file, title) {
  const form = new FormData()
  form.set('board_id', board)
  form.set('title', title)
  form.set('file', new Blob([await readFile(file)], { type: 'image/png' }), 'photo.png')
  return { method: 'POST', form }
}
const photoPath = (tile) => new URL(tile.image.thumbnail_url, origin)
const local = (url) => url.pathname + url.search
const sees = async (login, name) => {
  const [home, search] = await Promise.all([ask(login, '/dashboard'), ask(login, '/api/search/boards?q=' + name)])
  return [home.text.includes(name), search.data.some((board) => board.name === name)]
}

const id = (await expect(201, 'create', owner, '/api/boards', post({ name: word }))).data.id
const board = '/api/boards/' + id
const page = '/boards/' + id
const mine = (await expect(201, 'owner adds', owner, '/api/tiles', await upload(id, photos[0], word + 'one'))).data[0]
const photo = local(photoPath(mine))
await expect(200, 'owner notes', owner, '/api/tiles/' + mine.id, patch({ notes: 'owner secret' }))

async function closedTo(who, why) {
  for (const path of [board, page, '/api/tiles/' + mine.id, '/tiles/' + mine.id, photo, board + '/export?format=json', board + '/viewers']) {
    await expect(404, why, who, path)
  }
  assert.deepEqual(await sees(who, word), [false, false], why + ' but it is listed')
  check(!(await ask(who, '/api/search/tiles?q=' + word)).data.length, why + ' but its tiles are in search')
  await expect(refused, why, who, '/api/tiles', await upload(id, photos[0], 'no'))
  await expect(refused, why, who, '/api/tiles/copy', post({ tile_id: mine.id, board_id: id }))
}
async function cannotChange(who, why) {
  await expect(404, why, who, board, patch({ name: 'Taken' }))
  await expect(404, why, who, board, patch({ visibility: 'public' }))
  await expect(404, why, who, board, remove)
  await expect(404, why, who, '/api/tiles/' + mine.id, patch({ title: 'Taken' }))
  await expect(404, why, who, '/api/tiles/' + mine.id, remove)
  await expect(404, why, who, `${board}/tiles/${mine.id}`, remove)
  await expect(404, why, who, board + '/viewers', post({ identifier: who, can_add: true }))
  await expect(404, why, who, board + '/share-links', post({}))
}
async function cannotAdd(who, why) {
  await expect(refused, why, who, '/api/tiles', await upload(id, photos[0], 'no'))
  check(!(await ask(who, '/api/boards?filter=writable&pageSize=100')).data.some((item) => item.id === id), why + ' but it is offered')
}
async function opens(who, why) {
  for (const path of [board, page, '/api/tiles/' + mine.id, '/tiles/' + mine.id, photo]) await expect(200, why, who, path)
  for (const path of [page, '/api/tiles/' + mine.id, '/tiles/' + mine.id, board + '/export?format=json']) {
    check(!(await ask(who, path)).text.includes('owner secret'), 'private notes are in ' + path)
  }
}

console.log('A new board is private')
await closedTo(partner, 'not invited')
await cannotChange(partner, 'not invited')
await expect(403, 'not on the list', 'stranger@example.com', page)
await expect(403, 'nobody', null, photo)

console.log('Someone invited to look')
const people = JSON.parse((await expect(200, 'people', owner, board + '/viewers')).text).people
assert.deepEqual(people.sort(), [partner, kid].sort())
await expect(400, 'not on the list', owner, board + '/viewers', post({ identifier: 'stranger@example.com' }))
const guest = (await expect(201, 'invite', owner, board + '/viewers', post({ identifier: partner }))).data.user_id
await opens(partner, 'invited')
assert.deepEqual(await sees(partner, word), [true, true])
await cannotChange(partner, 'can only look')
await cannotAdd(partner, 'can only look')
await closedTo(kid, 'still not invited')

console.log('Someone who can add')
await expect(404, 'cannot promote themselves', partner, `${board}/viewers/${guest}`, patch({ can_add: true }))
await expect(200, 'promote', owner, `${board}/viewers/${guest}`, patch({ can_add: true }))
const theirs = (await expect(201, 'partner adds', partner, '/api/tiles', await upload(id, photos[1] ?? photos[0], 'Theirs'))).data[0]
await expect(200, 'partner notes', partner, '/api/tiles/' + theirs.id, patch({ notes: 'partner secret' }))
await cannotChange(partner, 'can add, not manage')
await expect(200, 'owner opens it', owner, '/tiles/' + theirs.id)
await expect(200, 'owner sees the photo', owner, local(photoPath(theirs)))
await expect(404, 'owner cannot edit it', owner, '/api/tiles/' + theirs.id, patch({ title: 'Taken' }))
for (const path of [page, '/api/tiles/' + theirs.id, board + '/export?format=json']) {
  check(!(await ask(owner, path)).text.includes('partner secret'), 'their private notes are in ' + path)
}
check((await ask(owner, page)).text.includes(partner.split('@')[0]), 'the board does not say who added it')
check((await ask(owner, '/tiles/' + theirs.id)).text.includes('Added by'), 'the tile does not say who added it')
await expect(404, 'outsider', kid, local(photoPath(theirs)))

console.log('Public to the list')
await expect(200, 'publish', owner, board, patch({ visibility: 'public' }))
await opens(kid, 'public')
assert.deepEqual(await sees(kid, word), [true, true])
await cannotChange(kid, 'public')
await cannotAdd(kid, 'public')
await expect(403, 'still not public to others', 'stranger@example.com', page)

console.log('Link only')
await expect(200, 'link only', owner, board, patch({ visibility: 'link_shared' }))
await expect(404, 'no link', kid, page)
await expect(404, 'no live link', kid, photo)
assert.deepEqual(await sees(kid, word), [false, false])
await expect(200, 'people who add keep access', partner, page)
const link = (await expect(201, 'create link', owner, board + '/share-links', post({}))).data
check(link.share_url.startsWith(origin + '/b/'), 'the link uses another address: ' + link.share_url)
const shared = new URL(link.share_url).pathname
check((await expect(200, 'link', kid, shared)).text.includes(word), 'the link does not show the board')
await expect(200, 'link photo', kid, photo)
await expect(404, 'the link is not an invitation', kid, page)
await expect(403, 'link without the list', 'stranger@example.com', shared)
const navigate = { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' }
await expect(200, 'tapped in webmail', kid, shared, { headers: navigate })
await expect(403, 'framed', kid, shared, { headers: { ...navigate, 'Sec-Fetch-Dest': 'iframe' } })
await expect(403, 'sent by another site', owner, board, { ...remove, headers: navigate })
await expect(200, 'revoke', owner, `${board}/share-links/${link.id}`, remove)
await expect(404, 'revoked', kid, shared)
await expect(404, 'revoked photo', kid, photo)

console.log('Taking access away')
await expect(200, 'private', owner, board, patch({ visibility: 'private' }))
await expect(200, 'only look', owner, `${board}/viewers/${guest}`, patch({ can_add: false }))
await cannotAdd(partner, 'no longer adds')
await expect(200, 'takes back their own', partner, `${board}/tiles/${theirs.id}`, remove)
await expect(404, 'owner no longer sees it', owner, '/api/tiles/' + theirs.id)
await expect(200, 'uninvite', owner, `${board}/viewers/${guest}`, remove)
await closedTo(partner, 'uninvited')

console.log('The owner can remove anything from their board')
await expect(201, 'invite again', owner, board + '/viewers', post({ identifier: partner, can_add: true }))
await expect(201, 'partner adds again', partner, board + '/tiles', post({ tile_id: theirs.id }))
await expect(refused, 'not someone else’s tile', partner, board + '/tiles', post({ tile_id: mine.id }))
await expect(200, 'owner removes it', owner, `${board}/tiles/${theirs.id}`, remove)
await expect(200, 'partner keeps it', partner, '/api/tiles/' + theirs.id)

console.log('The save tool’s placeholder key')
check((await ask(partner, '/api/boards', { headers: { Authorization: 'Bearer unused' } })).status === 200, 'the key was refused')
await expect(200, 'tidy up', owner, board, remove)
await closedTo(partner, 'deleted')
console.log(`${checks} checks passed.`)
