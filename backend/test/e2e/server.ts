import '../support/env'

import { registerHooks } from 'node:module'
import path from 'node:path'

import express from 'express'

import { APP_PORT, APP_URL, FAKES_PORT, FAKES_URL, HOST, users } from './config'
import { createFakes } from './fakes'

// The whole app for the browser tests (frontend/tests/e2e): the real backend, serving the built frontend given as argument.
// Only what is outside this project is replaced: the database by the in-memory one of the integration tests, and the
// auth and email services by fakes. Nothing is read from .env, so real services and data cannot be reached.

Object.assign(process.env, {
  DOTENV_CONFIG_PATH: 'none',
  AUTH_API_BASE_URL: FAKES_URL,
  NOTIFICATION_API_URL: `${FAKES_URL}/email`,
  CORS_ORIGINS: APP_URL,
  LOG_LEVEL: process.env.E2E_LOG_LEVEL ?? 'silent',
})

registerHooks({
  resolve(specifier, context, nextResolve) {
    const resolved = nextResolve(specifier, context)
    return resolved.url.endsWith('/src/database/drizzle.ts')
      ? { ...resolved, url: new URL('./drizzle.ts', import.meta.url).href }
      : resolved
  },
})

const frontend = path.resolve(process.argv[2] ?? '')

const { initializeTestDatabase, queryTestDatabase, resetTestDatabase } = await import('../support/database')
await initializeTestDatabase()

const { createApp } = await import('../../src/app')
const { membersCache } = await import('../../src/config/cache')

const reset = async () => {
  await resetTestDatabase()
  for (const { name, email } of Object.values(users)) {
    await queryTestDatabase(`INSERT INTO members (name, email, timezone) VALUES ($1, $2, 'UTC')`, [name, email])
  }
  membersCache.clear()
}
await reset()

const app = express()
app.use(express.static(frontend))
app.get(/^\/(?!api\/|auth\/).*/, (_req, res) => res.sendFile('index.html', { root: frontend })) // as in gcp/frontend
app.use(await createApp(true))

createFakes(reset).listen(FAKES_PORT, HOST)
app.listen(APP_PORT, HOST, () => console.log(`Serving ${frontend} on ${APP_URL}`))
