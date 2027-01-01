import { get } from 'node:http'

const headers = {
  Host: new URL(process.env.BOARDWALKER_ORIGIN).host,
  'Tailscale-User-Login': process.env.BOARDWALKER_PEOPLE.split(',')[0],
}
const req = get({ host: '127.0.0.1', port: 3000, path: '/api/boards?pageSize=1', headers }, (res) => {
  process.exit(res.statusCode === 200 ? 0 : 1)
})
req.setTimeout(8000, () => process.exit(1))
req.on('error', () => process.exit(1))
