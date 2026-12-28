// Run independently of Next: even the runtime needed to mount an error
// boundary can fail. Only observe initial board loads, not later lazy imports.
export const scriptRecovery = `(() => {
  if (!/^\\/(boards|b)\\/[^/]+\\/?$/.test(location.pathname) || location.pathname === '/boards/new') return
  const page = location.pathname + location.search
  const controller = new AbortController()
  const { signal } = controller
  const search = 'input[enterkeyhint="search"], input[type="search"]'
  let leaving = false
  let button
  let timer
  function cancel() {
    controller.abort()
    clearTimeout(timer)
    button?.remove()
  }
  function leftPage() {
    if (!signal.aborted && location.pathname + location.search !== page) cancel()
    return signal.aborted
  }
  function stop() {
    window.removeEventListener('error', failed, { capture: true })
  }
  function failed(event) {
    const script = event.target
    if (!(script instanceof HTMLScriptElement) || !script.src) return
    recover(script.src)
  }
  let failedURL
  let observed = false
  function runtime(path) {
    return path.startsWith('/_next/static/chunks/webpack-')
  }
  function recover(src, inferred = false) {
    const url = new URL(src)
    if (url.origin !== location.origin || !url.pathname.startsWith('/_next/static/chunks/')) return
    // WebKit can reuse a failed runtime across reloads even after other
    // chunks recover. Keep listening for it if another script failed first.
    if (observed && !runtime(url.pathname)) return
    if (!inferred) {
      observed = true
      if (runtime(url.pathname)) stop()
    }
    const alreadyRecovering = !!failedURL
    failedURL = url
    if (alreadyRecovering) return

    if (leftPage()) return
    function showRetry() {
      button = document.createElement('button')
      button.id = 'gallery-reload'
      button.type = 'button'
      button.className = 'fixed bottom-6 left-1/2 -translate-x-1/2 z-[1000] rounded-md bg-teal-700 px-4 py-3 text-white shadow-lg'
      button.textContent = 'Gallery couldn’t load. Reload page'
      button.onclick = () => retry(true)
      // A streamed modal makes the rest of the document inert, regardless of z-index.
      function placeRetry() {
        const host = document.querySelector('dialog.viewer:modal') || document.body
        if (button.parentNode !== host) host.appendChild(button)
      }
      placeRetry()
      if (new URLSearchParams(location.search).has('tile')) {
        const observer = new MutationObserver(placeRetry)
        observer.observe(document.body, { childList: true, subtree: true, attributeFilter: ['open'] })
        signal.addEventListener('abort', () => observer.disconnect(), { once: true })
      }
    }
    if (document.body) showRetry()
    else document.addEventListener('DOMContentLoaded', showRetry, { once: true, signal })

    let probing = false
    let manual = false
    let attempts = 0
    function reloadWhenIdle() {
      if (leaving || leftPage() || document.querySelector('.navigation-pending, [role="search"][aria-busy="true"]')) {
        manual = false
        if (button) {
          button.textContent = 'Gallery couldn’t load. Reload page'
          button.onclick = () => retry(true)
        }
        return
      }
      const query = Array.from(document.querySelectorAll(search)).find(input => input.value)
      if (query) {
        if (button) {
          button.textContent = 'Clear search to reload the gallery'
          button.onclick = () => query.focus()
        }
        window.addEventListener('boardwalker:search-cleared', reloadWhenIdle, { once: true, signal })
        return
      }
      location.reload()
    }
    async function retry(requested = false) {
      if (leftPage() || manual || (!requested && (probing || !navigator.onLine))) return
      clearTimeout(timer)
      if (requested) {
        leaving = false
        window.removeEventListener('boardwalker:search-cleared', reloadWhenIdle)
      }
      manual = requested
      probing = true
      // WebKit can reuse a failed script on an immediate document reload.
      // Refresh the resource first, including on a visitor's explicit retry.
      const target = failedURL
      let ready = false
      try {
        const response = await fetch(target, {
          cache: requested ? 'reload' : 'default',
          signal: AbortSignal.timeout(requested ? 3000 : 15000)
        })
        if (response.ok) {
          await response.blob()
          ready = true
        }
      } catch {}
      if (manual !== requested || leftPage()) return
      // A script error or a later runtime failure can supersede this probe.
      if (target.href !== failedURL.href) {
        manual = probing = false
        return retry(requested)
      }
      // Explicit retries can still get a fresh document if a deploy removed the chunk.
      if (ready || requested) {
        reloadWhenIdle()
        return
      }
      probing = false
      if (!leftPage() && ++attempts < 3) timer = setTimeout(retry, 1000 * 3 ** attempts)
    }
    // A reload (including our own) is manual-only if the failure persists.
    const navigation = performance.getEntriesByType('navigation')[0]
    if (!navigation || navigation.type === 'reload') return
    window.addEventListener('online', () => retry(), { signal })
    timer = setTimeout(retry, 1000)
  }
  // Hydration can finish before window.load, or while a probe is in flight.
  window.addEventListener('boardwalker:gallery-ready', cancel, { signal })
  // A native link can be waiting on its destination before pagehide fires.
  // Keep the manual button if navigation fails or the visitor returns via Back.
  window.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const link = event.target.closest?.('a[href]:not([download])')
    if (!link || (link.target && link.target !== '_self')) return
    if (link.origin !== location.origin || link.pathname + link.search !== page) leaving = true
  }, { capture: true, signal })
  window.addEventListener('input', event => {
    if (!event.target.matches?.(search)) cancel()
    // Native deletion also works when the search component never hydrated.
    else if (!event.target.value) window.dispatchEvent(new Event('boardwalker:search-cleared'))
  }, { capture: true, signal })
  // A cached document is frozen, not discarded. Back resumes this same script.
  window.addEventListener('pagehide', event => {
    if (!event.persisted) cancel()
  }, { signal })
  window.navigation?.addEventListener('currententrychange', leftPage, { signal })
  window.addEventListener('popstate', leftPage, { signal })
  window.addEventListener('error', failed, { capture: true, signal })
  window.addEventListener('load', stop, { once: true, signal })

  // React hoists async scripts ahead of inline head content. A streamed
  // response can therefore deliver a script error before we start listening.
  const failures = performance.getEntriesByType('resource').filter(entry =>
    entry.initiatorType === 'script' &&
    entry.name.startsWith(location.origin + '/_next/static/chunks/') &&
    (entry.responseStatus >= 400 || (entry.decodedBodySize === 0 && (
      entry.responseStatus === 0 ||
      // WebKit omits status. Exclude 304s (header bytes) and memory hits
      // (requestStart but no responseStart), which can both report zero body.
      (entry.responseStatus == null && !entry.transferSize && (!entry.requestStart || entry.responseStart))
    )))
  )
  const missed = failures.find(entry => runtime(new URL(entry.name).pathname)) || failures[0]
  if (missed) recover(missed.name, true)
})()`
