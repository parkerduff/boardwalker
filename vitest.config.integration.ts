import { defineConfig } from 'vitest/config'
import path from 'path'

export default defineConfig({
  test: {
    include: ['src/**/*.integration.test.ts', 'src/**/*.contract.test.ts'],
    environment: 'node',
    globals: true,
    testTimeout: 30000,
    env: {
      APP_ENV: 'test',
      ENABLE_TEST_AUTH_BYPASS: 'true',
      TEST_USER_ID: '11111111-1111-4111-8111-111111111111',
      API_KEY_PEPPER: 'test-pepper',
      SHARE_TOKEN_PEPPER: 'test-share-pepper',
      CURSOR_SECRET: 'test-cursor-secret',
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})
