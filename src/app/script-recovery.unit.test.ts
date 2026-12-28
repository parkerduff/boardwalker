import { runInNewContext } from 'node:vm'
import { afterEach, expect, it, vi } from 'vitest'
import { scriptRecovery } from './script-recovery'

class Script {
  constructor(public src: string) {}
}

function board(pathname = '/boards/123', type = 'navigate', resources: object[] = [], params = '') {
  vi.useFakeTimers()
  const window = new EventTarget()
  const location = { origin: 'https://example.org', pathname, search: params, href: pathname, reload: vi.fn() }
  const fetch = vi.fn().mockResolvedValue(new Response('script'))
  const appendChild = vi.fn()
  const search = { value: '', focus: vi.fn() }
  const querySelector = vi.fn()
  const navigator = { onLine: true }
  const disconnect = vi.fn()
  let mutate = () => {}
  runInNewContext(scriptRecovery, {
    URLSearchParams,
    MutationObserver: class {
      constructor(callback: () => void) { mutate = callback }
      observe() {}
      disconnect = disconnect
    },
    window, location, navigator, fetch, URL, Event, AbortSignal, AbortController, setTimeout, clearTimeout,
    HTMLScriptElement: Script,
    performance: { getEntriesByType: (kind: string) => kind === 'resource' ? resources : [{ type }] },
    document: {
      createElement: () => ({ remove: vi.fn() }), body: { appendChild },
      querySelector, querySelectorAll: () => [search],
    },
  })
  function fail(src = 'https://example.org/_next/static/chunks/page.js') {
    const event = new Event('error')
    Object.defineProperty(event, 'target', { value: new Script(src) })
    window.dispatchEvent(event)
  }
  return { window, location, navigator, fetch, appendChild, fail, reload: location.reload, search, querySelector, mutate: () => mutate(), disconnect }
}

afterEach(() => { vi.useRealTimers() })

it('moves the same manual retry into a streamed viewer and back until hydration', () => {
  const page = board('/b/share', 'reload', [], '?tile=123&photo=456')
  page.fail()
  const button = page.appendChild.mock.calls[0][0]
  const dialog = { appendChild: vi.fn() }
  page.querySelector.mockReturnValue(dialog)
  page.mutate()
  expect(dialog.appendChild).toHaveBeenCalledWith(button)
  button.parentNode = dialog
  page.mutate()
  expect(dialog.appendChild).toHaveBeenCalledOnce()
  page.querySelector.mockReturnValue(null)
  page.mutate()
  expect(page.appendChild).toHaveBeenNthCalledWith(2, button)
  page.window.dispatchEvent(new Event('boardwalker:gallery-ready'))
  expect(page.disconnect).toHaveBeenCalledOnce()
  expect(button.remove).toHaveBeenCalledOnce()
})

it('covers resource failures before the inline head script, not cache hits', async () => {
  const script = {
    initiatorType: 'script', name: 'https://example.org/_next/static/chunks/page.js',
    responseStatus: 0, decodedBodySize: 0,
  }
  const cached = board('/b/share', 'navigate', [{ ...script, decodedBodySize: 100 }])
  const failed = board('/b/share', 'navigate', [script])
  await vi.runAllTimersAsync()
  expect(cached.appendChild).not.toHaveBeenCalled()
  expect(failed.reload).toHaveBeenCalledOnce()
})

it('detects a failed script without Resource Timing responseStatus', async () => {
  const page = board('/b/share', 'navigate', [{
    initiatorType: 'script', name: 'https://example.org/_next/static/chunks/page.js',
    decodedBodySize: 0,
  }])
  await vi.runAllTimersAsync()
  expect(page.reload).toHaveBeenCalledOnce()
})

it('ignores empty WebKit timings for revalidated and memory-cached scripts', async () => {
  const script = {
    initiatorType: 'script', name: 'https://example.org/_next/static/chunks/layout.js',
    decodedBodySize: 0, requestStart: 38,
  }
  const page = board('/b/share', 'navigate', [
    { ...script, transferSize: 300, responseStart: 48 },
    { ...script, transferSize: 0, responseStart: 0 },
  ])
  await vi.runAllTimersAsync()
  expect(page.appendChild).not.toHaveBeenCalled()
  expect(page.fetch).not.toHaveBeenCalled()
})

it('prefers the actual script error to an ambiguous early timing', async () => {
  const page = board('/b/share', 'reload', [{
    initiatorType: 'script', name: 'https://example.org/_next/static/chunks/layout.js',
    decodedBodySize: 0,
  }])
  const runtime = 'https://example.org/_next/static/chunks/webpack.js'
  page.fail(runtime)
  await page.appendChild.mock.calls[0][0].onclick()
  expect(page.appendChild).toHaveBeenCalledOnce()
  expect(page.fetch.mock.calls[0][0].href).toBe(runtime)
  expect(page.reload).toHaveBeenCalledOnce()
})

it('refreshes the observed script if it fails during an inferred probe', async () => {
  const page = board('/b/share', 'navigate', [{
    initiatorType: 'script', name: 'https://example.org/_next/static/chunks/layout.js',
    decodedBodySize: 0,
  }])
  const runtime = 'https://example.org/_next/static/chunks/webpack.js'
  page.fetch.mockImplementationOnce(async () => {
    page.fail(runtime)
    return new Response('layout')
  })
  await vi.runAllTimersAsync()
  expect(page.fetch.mock.calls[1][0].href).toBe(runtime)
  expect(page.reload).toHaveBeenCalledOnce()
})

it.each(['navigate', 'reload'])('prioritizes a failed runtime over other failed chunks on %s', async type => {
  const page = board('/b/share', type)
  const runtime = 'https://example.org/_next/static/chunks/webpack-123.js'
  page.fail()
  page.fail(runtime)
  page.fail('https://example.org/_next/static/chunks/layout.js')
  if (type === 'reload') await page.appendChild.mock.calls[0][0].onclick()
  await vi.runAllTimersAsync()
  expect(page.fetch).toHaveBeenCalledOnce()
  expect(page.fetch.mock.calls[0][0].href).toBe(runtime)
  expect(page.reload).toHaveBeenCalledOnce()
})

it('refreshes the runtime when its error arrives during a page probe', async () => {
  const page = board()
  const runtime = 'https://example.org/_next/static/chunks/webpack-123.js'
  page.fail()
  page.fetch.mockImplementationOnce(async () => {
    page.fail(runtime)
    return new Response('page')
  })
  await vi.runAllTimersAsync()
  expect(page.fetch.mock.calls[1][0].href).toBe(runtime)
  expect(page.reload).toHaveBeenCalledOnce()
})

it('ignores slow loads, unrelated scripts and failures after load', async () => {
  const page = board()
  page.fail('https://other.org/_next/static/chunks/page.js')
  page.fail('https://example.org/analytics.js')
  await vi.advanceTimersByTimeAsync(60000)
  page.window.dispatchEvent(new Event('load'))
  page.fail()
  await vi.runAllTimersAsync()
  expect(page.appendChild).not.toHaveBeenCalled()
  expect(page.fetch).not.toHaveBeenCalled()
})

it.each(['/boards/123', '/b/share'])('recovers once after reconnecting on %s', async path => {
  const page = board(path)
  page.navigator.onLine = false
  page.fail()
  page.fail()
  await vi.runAllTimersAsync()
  expect(page.fetch).not.toHaveBeenCalled()
  page.navigator.onLine = true
  page.window.dispatchEvent(new Event('online'))
  await vi.runAllTimersAsync()
  expect(page.appendChild).toHaveBeenCalledOnce()
  expect(page.fetch).toHaveBeenCalledOnce()
  expect(page.reload).toHaveBeenCalledOnce()
})

it('allows a skip-link fragment change on the same board', async () => {
  const page = board()
  page.fail()
  page.location.href += '#main-content'
  await vi.runAllTimersAsync()
  expect(page.reload).toHaveBeenCalledOnce()
})

it.each(['boardwalker:gallery-ready', 'input', 'pagehide', 'popstate'])(
  'cancels a pending recovery on %s',
  async event => {
    const page = board()
    page.fetch.mockImplementation(async () => {
      if (event === 'popstate') page.location.pathname = '/dashboard'
      page.window.dispatchEvent(new Event(event))
      return new Response('script')
    })
    page.fail()
    await vi.runAllTimersAsync()
    expect(page.appendChild.mock.calls[0][0].remove).toHaveBeenCalledOnce()
    expect(page.reload).not.toHaveBeenCalled()
  },
)

it('keeps recovery when Back restores a frozen document', async () => {
  const page = board()
  page.navigator.onLine = false
  page.fail()
  page.window.dispatchEvent(Object.assign(new Event('pagehide'), { persisted: true }))
  await vi.runAllTimersAsync()
  expect(page.appendChild.mock.calls[0][0].remove).not.toHaveBeenCalled()
  page.window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
  page.navigator.onLine = true
  page.window.dispatchEvent(new Event('online'))
  await vi.runAllTimersAsync()
  expect(page.reload).toHaveBeenCalledOnce()
})

it.each(['native', 'hydrated'])('waits for %s search to clear without another probe', async mode => {
  const page = board()
  page.fail()
  page.search.value = 'Synthetic Photo'
  const input = new Event('input')
  Object.defineProperty(input, 'target', {
    value: Object.assign(page.search, {
      matches: (selector: string) => selector.includes('input[enterkeyhint="search"]'),
    }),
  })
  page.window.dispatchEvent(input)
  await vi.runAllTimersAsync()
  expect(page.reload).not.toHaveBeenCalled()
  const button = page.appendChild.mock.calls[0][0]
  expect(button.textContent).toContain('Clear search')
  button.onclick()
  expect(page.search.focus).toHaveBeenCalledOnce()
  page.search.value = ''
  page.window.dispatchEvent(mode === 'native' ? input : new Event('boardwalker:search-cleared'))
  expect(page.reload).toHaveBeenCalledOnce()
  expect(page.fetch).toHaveBeenCalledOnce()
})

it('does not interrupt pending navigation', async () => {
  const page = board()
  page.fail()
  page.querySelector.mockReturnValue({})
  await vi.runAllTimersAsync()
  expect(page.reload).not.toHaveBeenCalled()
  expect(page.appendChild.mock.calls[0][0].remove).not.toHaveBeenCalled()
})

it.each([
  ['/dashboard', false, 0],
  ['/dashboard', true, 1],
  ['/boards/123', false, 1],
] as const)('respects a native click to %s (new tab: %s)', async (pathname, ctrlKey, reloads) => {
  const page = board()
  page.fail()
  const click = Object.assign(new Event('click'), { button: 0, ctrlKey })
  const link = { origin: page.location.origin, pathname, search: '' }
  Object.defineProperty(click, 'target', { value: { closest: () => link } })
  page.window.dispatchEvent(click)
  await vi.runAllTimersAsync()
  expect(page.reload).toHaveBeenCalledTimes(reloads)
})

it('bounds probes on persistent failure and keeps manual recovery', async () => {
  const page = board()
  page.fetch.mockRejectedValue(new TypeError('network'))
  page.fail()
  await vi.runAllTimersAsync()
  expect(page.fetch).toHaveBeenCalledTimes(3)
  expect(page.reload).not.toHaveBeenCalled()
  await page.appendChild.mock.calls[0][0].onclick()
  expect(page.reload).toHaveBeenCalledOnce()
})

it.each(['navigate', 'reload'])('fetches before immediate manual retry on %s', async type => {
  const page = board('/b/share', type)
  page.fail()
  const button = page.appendChild.mock.calls[0][0]
  button.onclick()
  button.onclick()
  expect(page.reload).not.toHaveBeenCalled()
  await vi.runAllTimersAsync()
  expect(page.fetch).toHaveBeenCalledWith(expect.any(URL), expect.objectContaining({ cache: 'reload' }))
  expect(page.fetch).toHaveBeenCalledOnce()
  expect(page.reload).toHaveBeenCalledOnce()
})

it('never auto-reloads a reload', async () => {
  const page = board('/b/share', 'reload')
  page.fail()
  page.window.dispatchEvent(new Event('online'))
  await vi.runAllTimersAsync()
  expect(page.appendChild).toHaveBeenCalledOnce()
  expect(page.fetch).not.toHaveBeenCalled()
  expect(page.reload).not.toHaveBeenCalled()
})
