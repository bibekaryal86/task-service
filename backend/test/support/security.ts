import type { Express } from 'express'
import nock from 'nock'
import request from 'supertest'
import type { AuthToken } from 'task-service-common'

import { ACTOR_ID } from './constants'

import { env } from '@/config/env'

// Header and payload are fixed (exp far in the future). The third segment identifies the test user.
// The subject must match [\w-]+ (no dots), because requireAuth only accepts that JWT shape.
const makeToken = (subject: string) => `eyJhbGciOiJub25lIn0.eyJleHAiOjQxMDAwMDAwMDB9.${subject}`

export const testAuthTokens = {
  denied: makeToken('denied-token'), // valid token, no permissions at all
  invalid: makeToken('invalid-token'), // auth service answers 401
  wrongPlatform: makeToken('wrong-token'), // auth service answers 403
  authDown: makeToken('down-token'), // auth service answers 500
}

const authBody = (permissionNames: readonly string[]): AuthToken => ({
  platform: { id: Number(ACTOR_ID), platformName: 'test' },
  profile: { id: Number(ACTOR_ID), email: 'member-admin@example.test' },
  roles: [{ id: Number(ACTOR_ID), roleName: 'member-admin' }],
  permissions: permissionNames.map((permissionName, i) => ({ id: i + 1, permissionName })),
  isSuperUser: false,
})

let authScope: nock.Scope | undefined

const validate = (token: string) => {
  if (!authScope) throw new Error('Call stubAuthService() first')
  return authScope.get(/\/validate\/token$/).matchHeader('authorization', `Bearer ${token}`)
}

/**
 * Registers a token with the stubbed auth service. Rules are matched on the Authorization header,
 * so the real axios client runs and nothing in the stub depends on nock internals.
 */
export function registerToken(token: string, permissionNames: readonly string[]) {
  validate(token).reply(200, authBody(permissionNames))
}

/** A user holding exactly these permission names (any module). Call after stubAuthService(). */
export function tokenWithPermissionNames(...permissionNames: string[]) {
  const token = makeToken(`names-${permissionNames.join('-')}`)
  registerToken(token, permissionNames)
  return token
}

/**
 * Replaces the auth service at the HTTP layer. Needs AUTH_API_BASE_URL in the test environment.
 * Outbound calls to anything except localhost (supertest) fail loudly.
 */
export function stubAuthService() {
  const base = env.auth.apiBaseUrl
  if (!base) throw new Error('AUTH_API_BASE_URL must be set in the test environment')

  nock.cleanAll()
  nock.disableNetConnect()
  nock.enableNetConnect(/(127\.0\.0\.1|localhost)/)

  authScope = nock(new URL(base).origin).persist()

  validate(testAuthTokens.invalid).reply(401, {})
  validate(testAuthTokens.wrongPlatform).reply(403, {})
  validate(testAuthTokens.authDown).reply(500, {})
  validate(testAuthTokens.denied).reply(200, authBody([]))

  authScope.get(/\/ba_profiles\/list$/).reply(200, {
    profiles: [{ id: 1, firstName: 'Integration', lastName: 'Admin', email: 'member-admin@example.test' }],
  })
}

export function restoreAuthService() {
  nock.cleanAll()
  nock.enableNetConnect()
  authScope = undefined
}

export function authenticated(app: Express, token = testAuthTokens.invalid) {
  const authorization = `Bearer ${token}`

  return {
    get: (url: string) => request(app).get(url).set('Authorization', authorization),
    post: (url: string) => request(app).post(url).set('Authorization', authorization),
    patch: (url: string) => request(app).patch(url).set('Authorization', authorization),
    delete: (url: string) => request(app).delete(url).set('Authorization', authorization),
  }
}
