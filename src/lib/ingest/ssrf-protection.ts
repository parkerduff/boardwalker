/**
 * SSRF Protection Module
 *
 * Provides DNS resolution with IP validation to prevent Server-Side Request Forgery:
 * - Resolves hostname to IP addresses
 * - Validates all resolved IPs are globally routable public addresses
 * - Blocks private, loopback, link-local, multicast, and reserved ranges
 * - Supports DNS rebinding prevention by re-resolving before fetch
 */

import dns from 'dns'
import { promisify } from 'util'

const lookup = promisify(dns.lookup)
const resolve4 = promisify(dns.resolve4)
const resolve6 = promisify(dns.resolve6)

export interface DnsValidationResult {
  valid: boolean
  error?: string
  addresses?: string[]
}

/**
 * Check if an IPv4 address is a public, globally routable address
 */
export function isPublicIPv4(ip: string): boolean {
  const parts = ip.split('.').map(Number)
  if (parts.length !== 4 || parts.some((p) => isNaN(p) || p < 0 || p > 255)) {
    return false
  }

  const [a, b, c] = parts

  // Loopback: 127.0.0.0/8
  if (a === 127) return false

  // Private: 10.0.0.0/8
  if (a === 10) return false

  // Private: 172.16.0.0/12
  if (a === 172 && b >= 16 && b <= 31) return false

  // Private: 192.168.0.0/16
  if (a === 192 && b === 168) return false

  // Link-local: 169.254.0.0/16
  if (a === 169 && b === 254) return false

  // Current network (0.0.0.0/8)
  if (a === 0) return false

  // Broadcast (255.255.255.255)
  if (a === 255 && b === 255 && c === 255) return false

  // Multicast: 224.0.0.0/4 (224.0.0.0 - 239.255.255.255)
  if (a >= 224 && a <= 239) return false

  // Reserved for future use: 240.0.0.0/4 (240.0.0.0 - 255.255.255.255)
  if (a >= 240) return false

  // Carrier-grade NAT: 100.64.0.0/10
  if (a === 100 && b >= 64 && b <= 127) return false

  // Documentation/TEST-NET-1: 192.0.2.0/24
  if (a === 192 && b === 0 && c === 2) return false

  // Documentation/TEST-NET-2: 198.51.100.0/24
  if (a === 198 && b === 51 && c === 100) return false

  // Documentation/TEST-NET-3: 203.0.113.0/24
  if (a === 203 && b === 0 && c === 113) return false

  // Benchmarking: 198.18.0.0/15
  if (a === 198 && (b === 18 || b === 19)) return false

  // IETF Protocol Assignments: 192.0.0.0/24
  if (a === 192 && b === 0 && c === 0) return false

  return true
}

/**
 * Check if an IPv6 address is a public, globally routable address
 */
export function isPublicIPv6(ip: string): boolean {
  // Normalize IPv6: remove brackets if present
  const normalized = ip.replace(/^\[|\]$/g, '').toLowerCase()

  // Loopback: ::1
  if (normalized === '::1') return false

  // Unspecified: ::
  if (normalized === '::') return false

  // Handle IPv4-mapped addresses in mixed notation (e.g., ::ffff:10.0.0.1)
  const ipv4MappedMatch = normalized.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
  if (ipv4MappedMatch) {
    return isPublicIPv4(ipv4MappedMatch[1])
  }

  // Expand :: shorthand for reliable prefix checking
  const expanded = expandIPv6(normalized)
  if (!expanded) return false

  // IPv4-mapped in hex form: ::ffff:0:0/96 - check if the mapped IPv4 is public
  if (expanded.startsWith('0000:0000:0000:0000:0000:ffff:')) {
    const ipv4Part = expanded.slice(30)
    const ipv4 = convertMappedIPv4(ipv4Part)
    return ipv4 ? isPublicIPv4(ipv4) : false
  }

  // Link-local: fe80::/10
  if (expanded.startsWith('fe8') || expanded.startsWith('fe9') || expanded.startsWith('fea') || expanded.startsWith('feb')) {
    return false
  }

  // Unique local: fc00::/7 (fc00::/8 and fd00::/8)
  if (expanded.startsWith('fc') || expanded.startsWith('fd')) return false

  // Multicast: ff00::/8
  if (expanded.startsWith('ff')) return false

  // Documentation: 2001:db8::/32
  if (expanded.startsWith('2001:0db8:')) return false

  // Teredo tunneling: 2001:0000::/32 - often used for bypass
  if (expanded.startsWith('2001:0000:')) return false

  // 6to4: 2002::/16 - the embedded IPv4 must be public
  if (expanded.startsWith('2002:')) {
    const ipv4 = extract6to4IPv4(expanded)
    return ipv4 ? isPublicIPv4(ipv4) : false
  }

  // Discard-Only: 100::/64
  if (expanded.startsWith('0100:0000:0000:0000:')) return false

  // ORCHID v2: 2001:20::/28
  if (expanded.startsWith('2001:002')) return false

  return true
}

/**
 * Expand IPv6 address to full form for prefix comparison
 */
function expandIPv6(ip: string): string | null {
  try {
    // Handle :: expansion
    const parts = ip.split('::')
    if (parts.length > 2) return null

    let groups: string[]
    if (parts.length === 2) {
      const left = parts[0] ? parts[0].split(':') : []
      const right = parts[1] ? parts[1].split(':') : []
      const missing = 8 - left.length - right.length
      if (missing < 0) return null
      groups = [...left, ...Array(missing).fill('0000'), ...right]
    } else {
      groups = ip.split(':')
    }

    if (groups.length !== 8) return null

    return groups.map((g) => g.padStart(4, '0')).join(':')
  } catch {
    return null
  }
}

/**
 * Convert IPv4-mapped IPv6 suffix to IPv4 address
 */
function convertMappedIPv4(hexPart: string): string | null {
  try {
    const groups = hexPart.split(':')
    if (groups.length !== 2) return null

    const a = parseInt(groups[0].slice(0, 2), 16)
    const b = parseInt(groups[0].slice(2, 4), 16)
    const c = parseInt(groups[1].slice(0, 2), 16)
    const d = parseInt(groups[1].slice(2, 4), 16)

    return `${a}.${b}.${c}.${d}`
  } catch {
    return null
  }
}

/**
 * Extract embedded IPv4 from 6to4 address
 */
function extract6to4IPv4(expanded: string): string | null {
  try {
    // Format: 2002:AABB:CCDD:...
    const hex1 = expanded.slice(5, 9)
    const hex2 = expanded.slice(10, 14)

    const a = parseInt(hex1.slice(0, 2), 16)
    const b = parseInt(hex1.slice(2, 4), 16)
    const c = parseInt(hex2.slice(0, 2), 16)
    const d = parseInt(hex2.slice(2, 4), 16)

    return `${a}.${b}.${c}.${d}`
  } catch {
    return null
  }
}

/**
 * Validate all IP addresses are public
 */
function validateAddresses(addresses: string[]): DnsValidationResult {
  for (const addr of addresses) {
    const isIPv6 = addr.includes(':')
    const isPublic = isIPv6 ? isPublicIPv6(addr) : isPublicIPv4(addr)

    if (!isPublic) {
      // Log the offending address server-side for debugging, but do not
      // surface it to the client — leaking resolved IPs lets an attacker
      // enumerate internal/private ranges via URL ingest.
      console.warn(`SSRF block: hostname resolved to non-public address ${addr}`)
      return {
        valid: false,
        error: 'Address resolution failed validation',
      }
    }
  }

  return { valid: true, addresses }
}

/**
 * Resolve hostname and validate all IPs are public
 * This should be called immediately before making a connection
 */
export async function resolveAndValidate(hostname: string): Promise<DnsValidationResult> {
  // If hostname is already an IP address, validate it directly
  if (hostname.match(/^\d+\.\d+\.\d+\.\d+$/)) {
    return validateAddresses([hostname])
  }

  if (hostname.startsWith('[') && hostname.endsWith(']')) {
    const ipv6 = hostname.slice(1, -1)
    return validateAddresses([ipv6])
  }

  // Try to resolve hostname
  const addresses: string[] = []

  try {
    const ipv4Addresses = await resolve4(hostname)
    addresses.push(...ipv4Addresses)
  } catch {
    // IPv4 resolution failed, continue to try IPv6
  }

  try {
    const ipv6Addresses = await resolve6(hostname)
    addresses.push(...ipv6Addresses)
  } catch {
    // IPv6 resolution failed
  }

  if (addresses.length === 0) {
    // Fall back to dns.lookup
    try {
      const result = await lookup(hostname, { all: true })
      const lookupAddresses = Array.isArray(result) ? result : [result]
      for (const r of lookupAddresses) {
        if ('address' in r) {
          addresses.push(r.address)
        }
      }
    } catch {
      return {
        valid: false,
        error: `Failed to resolve hostname: ${hostname}`,
      }
    }
  }

  if (addresses.length === 0) {
    return {
      valid: false,
      error: `No addresses found for hostname: ${hostname}`,
    }
  }

  return validateAddresses(addresses)
}

/**
 * Create a validated URL that has passed SSRF checks
 * This performs initial validation but should be used with resolveAndValidate
 * immediately before the actual fetch (DNS rebinding prevention)
 */
export async function validateHostname(url: URL): Promise<DnsValidationResult> {
  return resolveAndValidate(url.hostname)
}
