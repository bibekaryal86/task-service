import type { Express } from 'express'
import nock from 'nock'
import request from 'supertest'

import type { AuthToken } from '@/lib/authsvc'

// Header and payload are fixed (exp far in the future). The third segment identifies the test user.
// The subject must match [\w-]+ (no dots), because requireAuth only accepts that JWT shape.
const makeToken = (subject: string) => `eyJhbGciOiJub25lIn0.eyJleHAiOjQxMDAwMDAwMDB9.${subject}`

export const memberActions = ['CREATE', 'READ', 'UPDATE', 'DELETE'] as const
export type MemberAction = (typeof memberActions)[number]

export const testAuthTokens = {
  member: makeToken('members-integration-test-token'), // all member permissions, nothing else
  denied: makeToken('members-integration-no-permissions'), // valid token, no permissions at all
  readOnly: makeToken('members-integration-read-only'), // TASKSVC_MEMBER_READ only
  invalid: makeToken('invalid-token'), // auth service answers 401
  wrongPlatform: makeToken('members-integration-wrong-platform'), // auth service answers 403
  authDown: makeToken('members-integration-auth-down'), // auth service answers 500
}

/** A user holding exactly these member permissions. Keep the arguments in memberActions order. */
export const tokenWithPermissions = (...actions: readonly MemberAction[]) => makeToken(`perms-${actions.join('-')}`)

const memberPermissionNames = (actions: readonly string[]) => actions.map((a) => `TASKSVC_MEMBER_${a}`)

const authBody = (permissionNames: readonly string[]): AuthToken => ({
  platform: { id: 1, platformName: 'test' },
  profile: { id: 1, email: 'member-admin@example.test' },
  roles: [{ id: 1, roleName: 'member-admin' }],
  permissions: permissionNames.map((permissionName, i) => ({ id: i + 1, permissionName })),
  isSuperUser: false,
})

const subsets = <T>(items: readonly T[]): T[][] =>
  items.reduce<T[][]>((acc, item) => acc.flatMap((s) => [s, [...s, item]]), [[]])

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
  const base = process.env.AUTH_API_BASE_URL
  if (!base) throw new Error('AUTH_API_BASE_URL must be set in the test environment')

  nock.cleanAll()
  nock.disableNetConnect()
  nock.enableNetConnect(/(127\.0\.0\.1|localhost)/)

  authScope = nock(new URL(base).origin).persist()

  validate(testAuthTokens.invalid).reply(401, {})
  validate(testAuthTokens.wrongPlatform).reply(403, {})
  validate(testAuthTokens.authDown).reply(500, {})
  validate(testAuthTokens.member).reply(200, authBody(memberPermissionNames(memberActions)))
  validate(testAuthTokens.denied).reply(200, authBody([]))
  validate(testAuthTokens.readOnly).reply(200, authBody(memberPermissionNames(['READ'])))

  // every combination of member permissions, for tokenWithPermissions(...)
  for (const actions of subsets(memberActions)) {
    validate(tokenWithPermissions(...actions)).reply(200, authBody(memberPermissionNames(actions)))
  }

  authScope.get(/\/ba_profiles\/list$/).reply(200, {
    profiles: [{ id: 1, firstName: 'Integration', lastName: 'Admin', email: 'member-admin@example.test' }],
  })
}

export function restoreAuthService() {
  nock.cleanAll()
  nock.enableNetConnect()
  authScope = undefined
}

export function authenticated(app: Express, token = testAuthTokens.member) {
  const authorization = `Bearer ${token}`

  return {
    get: (url: string) => request(app).get(url).set('Authorization', authorization),
    post: (url: string) => request(app).post(url).set('Authorization', authorization),
    patch: (url: string) => request(app).patch(url).set('Authorization', authorization),
    delete: (url: string) => request(app).delete(url).set('Authorization', authorization),
  }
}
