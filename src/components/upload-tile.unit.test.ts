import { afterEach, expect, it, vi } from 'vitest'
import { uploadTile } from './upload-tile'

function startUpload() {
  class FakeRequest {
    upload = {} as {
      onprogress: (event: Pick<ProgressEvent, 'loaded' | 'total' | 'lengthComputable'>) => void
      onload: () => void
    }
    open = vi.fn()
    send = vi.fn()
    setRequestHeader = vi.fn()
    onload!: () => void
    onerror!: () => void
    onabort!: () => void
    ontimeout!: () => void
  }
  const request = new FakeRequest()
  vi.stubGlobal('XMLHttpRequest', class { constructor() { return request } })
  const report = vi.fn()
  const body = new FormData()
  const result = uploadTile(body, 'selection-key', report)
  return { request, report, body, result }
}

afterEach(() => vi.unstubAllGlobals())

it('reports only measurable transfer progress, then waits for confirmation', async () => {
  const { request, report, body, result } = startUpload()
  expect(request.open).toHaveBeenCalledWith('POST', '/api/tiles')
  expect(request.setRequestHeader).toHaveBeenCalledWith('Idempotency-Key', 'selection-key')
  expect(request.send).toHaveBeenCalledExactlyOnceWith(body)

  for (const loaded of [0, 375, 999, 1000]) {
    request.upload.onprogress({ loaded, total: 1000, lengthComputable: loaded > 0 })
  }
  request.upload.onload()
  expect(report.mock.calls).toEqual([[37], [99], ['Processing…']])
  Object.assign(request, { status: 504, response: { error: { message: 'Lost confirmation' } } })
  request.onload()
  await expect(result).rejects.toThrow('Lost confirmation')
})

it('resolves on a successful response', async () => {
  const { request, result } = startUpload()
  Object.assign(request, { status: 201 })
  request.onload()
  await expect(result).resolves.toBeUndefined()
})

it.each(['error', 'abort', 'timeout'] as const)('rejects on %s without automatic retry', async event => {
  const { request, result } = startUpload()
  request[`on${event}`]()
  await expect(result).rejects.toThrow('Please try again')
  expect(request.send).toHaveBeenCalledTimes(1)
})
