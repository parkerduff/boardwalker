/**
 * SSRF Protection Unit Tests
 *
 * Tests URL validation and IP address validation without actual DNS lookups.
 */

import { describe, it, expect } from 'vitest'
import { validateUrl } from './url-validation'
import { isPublicIPv4, isPublicIPv6 } from './ssrf-protection'
import { createPinnedLookup } from './streaming-fetch'

describe('SSRF Protection - URL Validation', () => {
  describe('validateUrl', () => {
    it('accepts valid HTTP URLs', () => {
      const result = validateUrl('http://example.com/path')
      expect(result.valid).toBe(true)
      expect(result.url?.hostname).toBe('example.com')
    })

    it('accepts valid HTTPS URLs', () => {
      const result = validateUrl('https://example.com/path')
      expect(result.valid).toBe(true)
    })

    it('rejects file:// URLs', () => {
      const result = validateUrl('file:///etc/passwd')
      expect(result.valid).toBe(false)
      expect(result.error).toContain('Scheme not allowed')
    })

    it('rejects ftp:// URLs', () => {
      const result = validateUrl('ftp://ftp.example.com')
      expect(result.valid).toBe(false)
      expect(result.error).toContain('Scheme not allowed')
    })

    it('rejects data: URLs', () => {
      const result = validateUrl('data:text/html,<h1>hi</h1>')
      expect(result.valid).toBe(false)
      expect(result.error).toContain('Scheme not allowed')
    })

    it('rejects URLs with credentials', () => {
      const result = validateUrl('https://user:pass@example.com')
      expect(result.valid).toBe(false)
      expect(result.error).toContain('credentials')
    })

    it('rejects URLs with just username', () => {
      const result = validateUrl('https://admin@example.com')
      expect(result.valid).toBe(false)
      expect(result.error).toContain('credentials')
    })

    it('rejects non-standard ports', () => {
      const result = validateUrl('https://example.com:8443/')
      expect(result.valid).toBe(false)
      expect(result.error).toContain('Port not allowed')
    })

    it('accepts explicit port 443 for HTTPS', () => {
      const result = validateUrl('https://example.com:443/')
      expect(result.valid).toBe(true)
    })

    it('accepts explicit port 80 for HTTP', () => {
      const result = validateUrl('http://example.com:80/')
      expect(result.valid).toBe(true)
    })

    it('rejects localhost', () => {
      const result = validateUrl('http://localhost/')
      expect(result.valid).toBe(false)
      expect(result.error).toContain('blocked')
    })

    it('rejects 127.0.0.1', () => {
      const result = validateUrl('http://127.0.0.1/')
      expect(result.valid).toBe(false)
      expect(result.error).toContain('blocked')
    })

    it('rejects .local domains', () => {
      const result = validateUrl('http://server.local/')
      expect(result.valid).toBe(false)
      expect(result.error).toContain('suffix blocked')
    })

    it('rejects .internal domains', () => {
      const result = validateUrl('http://api.internal/')
      expect(result.valid).toBe(false)
      expect(result.error).toContain('suffix blocked')
    })

    it('rejects 10.x.x.x private IP', () => {
      const result = validateUrl('http://10.0.0.1/')
      expect(result.valid).toBe(false)
      expect(result.error).toContain('Private IP')
    })

    it('rejects 192.168.x.x private IP', () => {
      const result = validateUrl('http://192.168.1.1/')
      expect(result.valid).toBe(false)
      expect(result.error).toContain('Private IP')
    })

    it('rejects 172.16-31.x.x private IP', () => {
      const result = validateUrl('http://172.16.0.1/')
      expect(result.valid).toBe(false)
      expect(result.error).toContain('Private IP')
    })

    it('rejects 169.254.x.x link-local IP', () => {
      const result = validateUrl('http://169.254.0.1/')
      expect(result.valid).toBe(false)
      expect(result.error).toContain('Private IP')
    })

    it('rejects invalid URL format', () => {
      const result = validateUrl('not-a-url')
      expect(result.valid).toBe(false)
      expect(result.error).toContain('Invalid URL')
    })
  })
})

describe('SSRF Protection - IPv4 Validation', () => {
  describe('isPublicIPv4', () => {
    it('accepts public IP 8.8.8.8', () => {
      expect(isPublicIPv4('8.8.8.8')).toBe(true)
    })

    it('accepts public IP 1.1.1.1', () => {
      expect(isPublicIPv4('1.1.1.1')).toBe(true)
    })

    it('accepts public IP 93.184.216.34', () => {
      expect(isPublicIPv4('93.184.216.34')).toBe(true)
    })

    it('rejects loopback 127.0.0.1', () => {
      expect(isPublicIPv4('127.0.0.1')).toBe(false)
    })

    it('rejects loopback 127.255.255.255', () => {
      expect(isPublicIPv4('127.255.255.255')).toBe(false)
    })

    it('rejects private 10.0.0.0/8', () => {
      expect(isPublicIPv4('10.0.0.1')).toBe(false)
      expect(isPublicIPv4('10.255.255.255')).toBe(false)
    })

    it('rejects private 172.16.0.0/12', () => {
      expect(isPublicIPv4('172.16.0.1')).toBe(false)
      expect(isPublicIPv4('172.31.255.255')).toBe(false)
    })

    it('accepts non-private 172.15.0.1', () => {
      expect(isPublicIPv4('172.15.0.1')).toBe(true)
    })

    it('accepts non-private 172.32.0.1', () => {
      expect(isPublicIPv4('172.32.0.1')).toBe(true)
    })

    it('rejects private 192.168.0.0/16', () => {
      expect(isPublicIPv4('192.168.0.1')).toBe(false)
      expect(isPublicIPv4('192.168.255.255')).toBe(false)
    })

    it('rejects link-local 169.254.0.0/16', () => {
      expect(isPublicIPv4('169.254.0.1')).toBe(false)
      expect(isPublicIPv4('169.254.169.254')).toBe(false) // AWS metadata
    })

    it('rejects carrier-grade NAT 100.64.0.0/10', () => {
      expect(isPublicIPv4('100.64.0.1')).toBe(false)
      expect(isPublicIPv4('100.127.255.255')).toBe(false)
    })

    it('accepts non-CGNAT 100.63.0.1', () => {
      expect(isPublicIPv4('100.63.0.1')).toBe(true)
    })

    it('accepts non-CGNAT 100.128.0.1', () => {
      expect(isPublicIPv4('100.128.0.1')).toBe(true)
    })

    it('rejects multicast 224-239.x.x.x', () => {
      expect(isPublicIPv4('224.0.0.1')).toBe(false)
      expect(isPublicIPv4('239.255.255.255')).toBe(false)
    })

    it('rejects reserved 240-255.x.x.x', () => {
      expect(isPublicIPv4('240.0.0.1')).toBe(false)
      expect(isPublicIPv4('255.255.255.255')).toBe(false)
    })

    it('rejects current network 0.x.x.x', () => {
      expect(isPublicIPv4('0.0.0.0')).toBe(false)
      expect(isPublicIPv4('0.255.255.255')).toBe(false)
    })

    it('rejects TEST-NET-1 192.0.2.0/24', () => {
      expect(isPublicIPv4('192.0.2.1')).toBe(false)
    })

    it('rejects TEST-NET-2 198.51.100.0/24', () => {
      expect(isPublicIPv4('198.51.100.1')).toBe(false)
    })

    it('rejects TEST-NET-3 203.0.113.0/24', () => {
      expect(isPublicIPv4('203.0.113.1')).toBe(false)
    })

    it('rejects benchmarking 198.18.0.0/15', () => {
      expect(isPublicIPv4('198.18.0.1')).toBe(false)
      expect(isPublicIPv4('198.19.255.255')).toBe(false)
    })

    it('rejects invalid IP format', () => {
      expect(isPublicIPv4('256.1.1.1')).toBe(false)
      expect(isPublicIPv4('1.1.1')).toBe(false)
      expect(isPublicIPv4('not-an-ip')).toBe(false)
    })
  })
})

describe('SSRF Protection - IPv6 Validation', () => {
  describe('isPublicIPv6', () => {
    it('accepts public IPv6 2607:f8b0:4004:800::200e (Google)', () => {
      expect(isPublicIPv6('2607:f8b0:4004:800::200e')).toBe(true)
    })

    it('accepts public IPv6 2606:4700:4700::1111 (Cloudflare)', () => {
      expect(isPublicIPv6('2606:4700:4700::1111')).toBe(true)
    })

    it('rejects loopback ::1', () => {
      expect(isPublicIPv6('::1')).toBe(false)
    })

    it('rejects unspecified ::', () => {
      expect(isPublicIPv6('::')).toBe(false)
    })

    it('rejects link-local fe80::/10', () => {
      expect(isPublicIPv6('fe80::1')).toBe(false)
      expect(isPublicIPv6('fe80:1234::5678')).toBe(false)
    })

    it('rejects unique local fc00::/7', () => {
      expect(isPublicIPv6('fc00::1')).toBe(false)
      expect(isPublicIPv6('fd00::1')).toBe(false)
      expect(isPublicIPv6('fdff:ffff:ffff:ffff::')).toBe(false)
    })

    it('rejects multicast ff00::/8', () => {
      expect(isPublicIPv6('ff02::1')).toBe(false)
    })

    it('rejects documentation 2001:db8::/32', () => {
      expect(isPublicIPv6('2001:db8::1')).toBe(false)
      expect(isPublicIPv6('2001:db8:1234:5678::')).toBe(false)
    })

    it('rejects Teredo 2001:0000::/32', () => {
      expect(isPublicIPv6('2001:0000::1')).toBe(false)
      expect(isPublicIPv6('2001:0:1234::')).toBe(false)
    })

    it('rejects IPv4-mapped with private IPv4', () => {
      expect(isPublicIPv6('::ffff:10.0.0.1')).toBe(false)
      expect(isPublicIPv6('::ffff:192.168.1.1')).toBe(false)
      expect(isPublicIPv6('::ffff:127.0.0.1')).toBe(false)
    })

    it('rejects 6to4 with private IPv4 embedded', () => {
      // 2002:0a00:0001:: encodes 10.0.0.1
      expect(isPublicIPv6('2002:0a00:0001::')).toBe(false)
      // 2002:c0a8:0101:: encodes 192.168.1.1
      expect(isPublicIPv6('2002:c0a8:0101::')).toBe(false)
    })

    it('accepts 6to4 with public IPv4 embedded', () => {
      // 2002:0808:0808:: encodes 8.8.8.8
      expect(isPublicIPv6('2002:0808:0808::')).toBe(true)
    })

    it('handles bracketed IPv6 addresses', () => {
      expect(isPublicIPv6('[::1]')).toBe(false)
      expect(isPublicIPv6('[2607:f8b0:4004:800::200e]')).toBe(true)
    })
  })
})

describe('SSRF Protection - Pinned Lookup', () => {
  it('returns only prevalidated addresses', () => {
    const lookup = createPinnedLookup(['93.184.216.34', '2606:2800:220:1:248:1893:25c8:1946'])

    lookup('example.com', { all: true }, (err, address) => {
      expect(err).toBeNull()
      expect(address).toEqual([
        { address: '93.184.216.34', family: 4 },
        { address: '2606:2800:220:1:248:1893:25c8:1946', family: 6 },
      ])
    })
  })

  it('honors requested address family', () => {
    const lookup = createPinnedLookup(['93.184.216.34', '2606:2800:220:1:248:1893:25c8:1946'])

    lookup('example.com', { family: 4 }, (err, address, family) => {
      expect(err).toBeNull()
      expect(address).toBe('93.184.216.34')
      expect(family).toBe(4)
    })
  })

  it('fails closed when no pinned address matches the requested family', () => {
    const lookup = createPinnedLookup(['93.184.216.34'])

    lookup('example.com', { family: 6 }, (err) => {
      expect(err?.code).toBe('ENOTFOUND')
    })
  })
})
