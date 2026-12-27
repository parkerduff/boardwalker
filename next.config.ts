import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // typedRoutes disabled for now - causes friction during development
  // typedRoutes: true,
  allowedDevOrigins: ['127.0.0.1'],
  
  // Allow server actions from dev proxies
  experimental: {
    // Buffer the full 20 MiB image plus multipart fields and boundaries.
    middlewareClientMaxBodySize: 21 * 1024 * 1024,
    serverActions: {
      allowedOrigins: ['localhost:3000', 'localhost:3001', '127.0.0.1'],
    },
  },
}

export default nextConfig
