import { MAX_REQUEST_SIZE } from './src/lib/ingest/image-limits'
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // typedRoutes disabled for now - causes friction during development
  // typedRoutes: true,
  allowedDevOrigins: ['127.0.0.1'],
  // The image optimizer skips middleware, so it would skip the access check too.
  images: { unoptimized: process.env.BOARDWALKER_MODE === 'personal' },
  
  // Allow server actions from dev proxies
  experimental: {
    middlewareClientMaxBodySize: MAX_REQUEST_SIZE,
    serverActions: {
      allowedOrigins: ['localhost:3000', 'localhost:3001', '127.0.0.1'],
    },
  },
}

export default nextConfig
