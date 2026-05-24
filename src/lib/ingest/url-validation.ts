/**
 * URL Validation Module
 *
 * Validates URLs before fetch operations per security requirements:
 * - Scheme allowlist: http, https only
 * - Port allowlist: 80, 443 only
 * - Reject URLs with credentials (user:pass@host)
 * - Block internal hostnames before DNS resolution
 */

// Allowed schemes
const ALLOWED_SCHEMES = new Set(['http:', 'https:'])

// Allowed ports (empty string means default port for the scheme)
const ALLOWED_PORTS: Record<string, Set<string>> = {
  'http:': new Set(['', '80']),
  'https:': new Set(['', '443']),
}

// Blocked hostname patterns (checked before DNS)
const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  '127.0.0.1',
  '::1',
  '[::1]',
  '0.0.0.0',
])

// Blocked hostname suffixes
const BLOCKED_HOSTNAME_SUFFIXES = ['.local', '.localhost', '.internal']

export interface UrlValidationResult {
  valid: boolean
  error?: string
  url?: URL
}

/**
 * Validate a URL for safe fetching
 */
export function validateUrl(input: string): UrlValidationResult {
  let url: URL

  try {
    url = new URL(input)
  } catch {
    return { valid: false, error: 'Invalid URL format' }
  }

  // Check scheme
  if (!ALLOWED_SCHEMES.has(url.protocol)) {
    return {
      valid: false,
      error: `Scheme not allowed: ${url.protocol.replace(':', '')}. Only http and https are permitted.`,
    }
  }

  // Check for credentials
  if (url.username || url.password) {
    return {
      valid: false,
      error: 'URLs with credentials (user:pass@host) are not allowed',
    }
  }

  // Check port
  const allowedPorts = ALLOWED_PORTS[url.protocol]
  if (!allowedPorts || !allowedPorts.has(url.port)) {
    return {
      valid: false,
      error: `Port not allowed: ${url.port || 'default'}. Only standard HTTP(S) ports (80, 443) are permitted.`,
    }
  }

  // Check hostname against blocklist (before DNS)
  const hostname = url.hostname.toLowerCase()

  if (BLOCKED_HOSTNAMES.has(hostname)) {
    return {
      valid: false,
      error: `Hostname blocked: ${hostname}`,
    }
  }

  // Check hostname suffixes
  for (const suffix of BLOCKED_HOSTNAME_SUFFIXES) {
    if (hostname.endsWith(suffix)) {
      return {
        valid: false,
        error: `Hostname suffix blocked: ${suffix}`,
      }
    }
  }

  // Check for IP addresses in hostname (will be validated by SSRF protection)
  // But we can block obvious private ranges here for early rejection
  if (isObviousPrivateIP(hostname)) {
    return {
      valid: false,
      error: `Private IP address not allowed: ${hostname}`,
    }
  }

  return { valid: true, url }
}

/**
 * Quick check for obvious private IP formats
 * Full validation happens in SSRF protection with DNS resolution
 */
function isObviousPrivateIP(hostname: string): boolean {
  // IPv4 patterns
  if (/^10\./.test(hostname)) return true
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(hostname)) return true
  if (/^192\.168\./.test(hostname)) return true
  if (/^169\.254\./.test(hostname)) return true // Link-local
  if (/^127\./.test(hostname)) return true // Loopback
  if (/^0\./.test(hostname)) return true // Current network

  // IPv6 patterns (simplified checks)
  const lower = hostname.toLowerCase()
  if (lower.startsWith('[fc') || lower.startsWith('[fd')) return true // Unique local
  if (lower.startsWith('[fe80:')) return true // Link-local
  if (lower.startsWith('[::ffff:')) return true // IPv4-mapped

  return false
}
