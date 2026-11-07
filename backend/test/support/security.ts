import type { Express } from 'express'
import nock from 'nock'
import request from 'supertest'

const makeToken = (subject: string) => `eyJhbGciOiJub25lIn0.eyJleHAiOjQxMDAwMDAwMDB9.${subject}`

export const memberActions = ['CREATE', 'READ', 'UPDATE', 'DELETE'] as const
export type MemberAction = (typeof memberActions)[number]

export const testAuthTokens = {
  member: makeToken('members-integration-test-token'),
  denied: makeToken('members-integration-no-permissions'),
  readOnly: makeToken('members-integration-read-only'),
  invalid: makeToken('invalid-token'),
  wrongPlatform: makeToken('members-integration-wrong-platform'),
  authDown: makeToken('members-integration-auth-down'),
}

export const tokenWithPermissions = (...actions: readonly MemberAction[]) => makeToken(`perms-${actions.join('-')}`)

const subsets = <T>(items: readonly T[]): T[][] =>
  items.reduce<T[][]>((acc, item) => acc.flatMap((s) => [s, [...s, item]]), [[]])

const okBody = (actions: readonly string[]) => ({
  platform: { id: 1, platformName: 'test' },
  profile: { id: 1, email: 'member-admin@example.test' },
  roles: [],
  permissions: actions.map((action, i) => ({ id: i + 1, permissionName: `TASKSVC_MEMBER_${action}` })),
  isSuperUser: false,
})

/**
 * Replaces the auth service at the HTTP layer, so the real axios client runs:
 * response parsing, status mapping and the fail-closed behavior.
 * Needs AUTH_API_BASE_URL in the test environment.
 */
export function stubAuthService() {
  const base = process.env.AUTH_API_BASE_URL
  if (!base) throw new Error('AUTH_API_BASE_URL must be set in the test environment')

  nock.cleanAll()
  nock.disableNetConnect()
  nock.enableNetConnect(/(127\.0\.0\.1|localhost)/)

  nock.emitter.on('no match', (_req: unknown) => {
    //const r = _req as { method?: string; hostname?: string; host?: string; path?: string }
    //const host = r.hostname ?? r.host ?? ''
    // if (!/(127\.0\.0\.1|localhost)/.test(host)) console.error('[nock-debug] no match', r.method, host, r.path)
  })

  const auth = nock(new URL(base).origin).persist()
  const validate = (token: string) => auth.get(/\/validate\/token$/).matchHeader('authorization', `Bearer ${token}`)

  validate(testAuthTokens.invalid).reply(401, {})
  validate(testAuthTokens.wrongPlatform).reply(403, {})
  validate(testAuthTokens.authDown).reply(500, {})
  validate(testAuthTokens.member).reply(200, okBody(memberActions))
  validate(testAuthTokens.denied).reply(200, okBody([]))
  validate(testAuthTokens.readOnly).reply(200, okBody(['READ']))

  for (const actions of subsets(memberActions)) {
    validate(tokenWithPermissions(...actions)).reply(200, okBody(actions))
  }

  auth.get(/\/ba_profiles\/list$/).reply(200, {
    profiles: [{ id: 1, firstName: 'Integration', lastName: 'Admin', email: 'member-admin@example.test' }],
  })
}

export function restoreAuthService() {
  nock.cleanAll()
  nock.enableNetConnect()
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
