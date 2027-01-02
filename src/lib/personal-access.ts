/** The Tailscale login making this request, or null if it is not on the list. */
export function personalLogin(
  headers: Headers,
  people = process.env.BOARDWALKER_PEOPLE
): string | null {
  // Tailscale Serve replaces this header on every request, and the app is
  // published only on the VM's loopback. Loopback hosts get no exception,
  // because a tailnet client can choose its own Host header.
  const login = headers.get('tailscale-user-login')?.toLowerCase()
  return login && people?.toLowerCase().split(',').includes(login) ? login : null
}

/**
 * Decide whether a request may reach the personal library, which has no login.
 * Returns the origin the browser is using, or null to refuse the request.
 */
export function personalOrigin(
  headers: Headers,
  privateOrigin = process.env.BOARDWALKER_ORIGIN,
  people = process.env.BOARDWALKER_PEOPLE,
  method = 'GET'
): string | null {
  const host = headers.get('host')
  let origin: string
  if (privateOrigin) {
    if (!personalLogin(headers, people)) return null
    if (host !== new URL(privateOrigin).host) return null
    origin = privateOrigin
  } else {
    if (host !== '127.0.0.1:3000' && host !== 'localhost:3000') return null
    origin = 'http://' + host
  }

  const from = headers.get('origin')
  const site = headers.get('sec-fetch-site')
  if (from && from !== origin) return null
  if (site && site !== 'same-origin' && site !== 'none') {
    // A board link tapped in webmail or a chat site. The other site cannot read
    // the page, frame it or send a change this way.
    const opened = privateOrigin && method === 'GET' &&
      headers.get('sec-fetch-mode') === 'navigate' && headers.get('sec-fetch-dest') === 'document'
    if (!opened) return null
  }
  return origin
}
