// Run independently of Next: even the runtime needed to mount an error
// boundary can fail. Only observe initial board loads, not later lazy imports.
export const scriptRecovery = `(() => {
  if (!/^\\/(boards|b)\\/[^/]+\\/?$/.test(location.pathname) || location.pathname === '/boards/new') return
  function stop() {
    window.removeEventListener('error', failed, { capture: true })
  }
  function failed(event) {
    const script = event.target
    if (!(script instanceof HTMLScriptElement) || !script.src) return
    recover(script.src)
  }
  function recover(src) {
    const url = new URL(src)
    if (url.origin !== location.origin || !url.pathname.startsWith('/_next/static/chunks/')) return
    stop()

    const page = location.pathname + location.search
    function showRetry() {
      const button = document.createElement('button')
      button.id = 'gallery-reload'
      button.type = 'button'
      button.className = 'fixed bottom-6 left-1/2 -translate-x-1/2 z-[1000] rounded-md bg-teal-700 px-4 py-3 text-white shadow-lg'
      button.textContent = 'Gallery couldn’t load. Reload page'
      button.onclick = () => location.reload()
      document.body.appendChild(button)
    }
    if (document.body) showRetry()
    else document.addEventListener('DOMContentLoaded', showRetry, { once: true })

    // A reload (including our own) is manual-only if the failure persists.
    const navigation = performance.getEntriesByType('navigation')[0]
    if (!navigation || navigation.type === 'reload') return
    let probing = false
    let timer
    let attempts = 0
    async function retry() {
      if (probing || !navigator.onLine || location.pathname + location.search !== page) return
      clearTimeout(timer)
      probing = true
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(15000) })
        if (response.ok) {
          await response.blob()
          if (location.pathname + location.search !== page) return
          location.reload()
          return
        }
      } catch {}
      probing = false
      if (++attempts < 3) timer = setTimeout(retry, 1000 * 3 ** attempts)
    }
    window.addEventListener('online', retry)
    timer = setTimeout(retry, 1000)
  }
  window.addEventListener('error', failed, { capture: true })
  window.addEventListener('load', stop, { once: true })

  // React hoists async scripts ahead of inline head content. A streamed
  // response can therefore deliver a script error before we start listening.
  const missed = performance.getEntriesByType('resource').find(entry =>
    entry.initiatorType === 'script' &&
    entry.name.startsWith(location.origin + '/_next/static/chunks/') &&
    (entry.responseStatus >= 400 || (!entry.responseStatus && entry.decodedBodySize === 0))
  )
  if (missed) recover(missed.name)
})()`
