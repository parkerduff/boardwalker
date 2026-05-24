import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // typedRoutes disabled for now - causes friction during development
  // typedRoutes: true,
  allowedDevOrigins: ['127.0.0.1'],
  
  // Allow server actions from dev proxies
  experimental: {
    serverActions: {
      allowedOrigins: ['localhost:3000', 'localhost:3001', '127.0.0.1'],
    },
  },
}

export default nextConfig
