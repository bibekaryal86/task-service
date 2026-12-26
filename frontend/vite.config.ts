import path from 'path'

import react from '@vitejs/plugin-react'
// import { defineConfig } from 'vite'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@/actions': path.resolve(__dirname, 'src/actions/index.ts'),
      '@/components': path.resolve(__dirname, 'src/components/index.ts'),
      '@/contexts': path.resolve(__dirname, 'src/contexts/index.ts'),
      '@/constants': path.resolve(__dirname, 'src/constants/index.ts'),
      '@/pages': path.resolve(__dirname, 'src/pages/index.ts'),
      '@/queries': path.resolve(__dirname, 'src/queries/index.ts'),
      '@/routes': path.resolve(__dirname, 'src/routes/index.ts'),
      '@/services': path.resolve(__dirname, 'src/services/index.ts'),
      '@/stores': path.resolve(__dirname, 'src/stores/index.ts'),
      '@/styles': path.resolve(__dirname, 'src/styles/index.ts'),
      '@/tests': path.resolve(__dirname, 'src/tests/index.ts'),
      '@/types': path.resolve(__dirname, 'src/types/index.ts'),
      '@/utils': path.resolve(__dirname, 'src/utils/index.ts'),
    },
  },
  server: {
    port: 7301,
    strictPort: true,
    open: false,
    cors: true,
    proxy: {
      '/auth/api': {
        target: 'http://localhost:7401',
        changeOrigin: true,
        secure: false,
      },
      '/api': {
        target: 'http://localhost:7401',
        changeOrigin: true,
        secure: false,
      },
    },
  },
  test: {
    environment: 'jsdom',
    // Not vmThreads: it leaks memory from file to file, until the worker runs out of heap on small CI runners.
    pool: 'threads',
    environmentOptions: { jsdom: { url: 'http://localhost:3000' } },
    globals: true,
    setupFiles: ['./src/tests/setup.ts'],
    css: false,
    exclude: ['tests/e2e/**', 'node_modules/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/tests/**', 'src/**/*.d.ts', 'src/main.tsx'],
      thresholds: { lines: 90, functions: 90, branches: 90, statements: 90 },
    },
  },
})
