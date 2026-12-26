import { defineConfig, devices } from '@playwright/test'

import { APP_URL } from '../backend/test/e2e/config'

const CI = Boolean(process.env.CI)
const BUILD = 'node_modules/.cache/e2e' // apart from dist, which is what gets deployed

// The dates in the tests, the server and the browser have to agree on what "today" is
process.env.TZ = 'UTC'

// The tests run against the built app and the real backend, see backend/test/e2e/server.ts.
export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results',
  workers: 1, // the tests share one server and its database
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: APP_URL,
    timezoneId: 'UTC',
    actionTimeout: 5_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: [
      `vite build --logLevel error --outDir ${BUILD} --emptyOutDir`,
      'cd ../backend',
      `tsx --tsconfig tsconfig.test.json test/e2e/server.ts ../frontend/${BUILD}`,
    ].join(' && '),
    url: `${APP_URL}/api/v1/tests/ping`,
    env: { VITE_TSKSVC_APPID: '1', TZ: 'UTC' },
    timeout: 120_000,
  },
})
