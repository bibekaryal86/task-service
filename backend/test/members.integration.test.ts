import type { Express } from 'express'
import request from 'supertest'
import { permissions } from 'task-service-common'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { ACTOR_ID } from './support/constants'
import { closeTestDatabase, initializeTestDatabase, readAuditRows, resetTestDatabase } from './support/database'
import {
  authenticated,
  stubAuthService,
  testAuthTokens,
  restoreAuthService,
  tokenWithPermissionNames,
} from './support/security'

vi.mock('@/database/drizzle', async () => {
  const { getTestDatabase } = await import('./support/database')
  return {
    db: getTestDatabase(),
    isDbReady: async () => true,
  }
})

const memberUrl = '/api/v1/members'
const MISSING_ID = '999999'

const PERMISSIONS = {
  READ: permissions.members.read,
  CREATE: permissions.members.create,
  UPDATE: permissions.members.update,
  DELETE: permissions.members.delete,
} as const
const AUDIT_READ = permissions.members.audit
type Action = keyof typeof PERMISSIONS
const ALL_ACTIONS = Object.keys(PERMISSIONS) as Action[]

type Json = Record<string, unknown>
const newMember = (n = 1): Json => ({ name: `Member ${n}`, email: `member${n}@example.test`, timezone: 'UTC' })

describe('members HTTP integration', () => {
  let app: Express
  let allToken: string // every config permission
  let auditReaderToken: string

  beforeAll(async () => {
    stubAuthService()
    await initializeTestDatabase()
    allToken = tokenWithPermissionNames(...ALL_ACTIONS.map((a) => PERMISSIONS[a]))
    auditReaderToken = tokenWithPermissionNames(PERMISSIONS.READ, AUDIT_READ)

    const { createApp } = await import('../src/app')
    app = await createApp(true)
  })

  afterAll(async () => {
    restoreAuthService()
    await closeTestDatabase()
  })

  beforeEach(async () => {
    await resetTestDatabase()
  })

  const api = (token: string) => authenticated(app, token)

  async function createMember(body: Json = newMember()) {
    const res = await api(allToken).post(memberUrl).send(body).expect(200)
    return res.body.data[0] as Json & { id: string }
  }

  describe('create', () => {
    it('creates a member and records the caller as creator and updater', async () => {
      const res = await api(allToken)
        .post(memberUrl)
        .send({ name: 'Casey Member', email: 'casey@example.test', timezone: 'America/Los_Angeles' })
        .expect(200)

      expect(res.body.data).toHaveLength(1)
      expect(res.body.data[0]).toMatchObject({
        id: expect.any(String),
        name: 'CASEY MEMBER',
        email: 'casey@example.test',
        timezone: 'America/Los_Angeles',
        createdBy: ACTOR_ID,
        updatedBy: ACTOR_ID,
      })
      expect(res.body.metadata.responseCrudInfo.insertedRowsCount).toBe(1)
    })

    it('ignores id and audit fields sent by the client', async () => {
      const res = await api(allToken)
        .post(memberUrl)
        .send({ ...newMember(), id: '77', createdBy: 999, updatedBy: 999 })
        .expect(400)

      expect(res.body.data).toEqual([])
      expect(res.body.metadata.responseStatusInfo.errMsg).toContain('Unrecognized keys: "id", "createdBy", "updatedBy')
    })

    it.each<[string, Json]>([
      ['empty name', { ...newMember(), name: '' }],
      ['blank name', { ...newMember(), name: '   ' }],
      ['missing name', { email: 'a@example.test', timezone: 'UTC' }],
      ['missing email', { name: 'A', timezone: 'UTC' }],
      ['invalid email', { ...newMember(), email: 'not-an-email' }],
      ['unknown timezone', { ...newMember(), timezone: 'Not/A_Timezone' }],
      ['wrong types', { name: 123, email: 456, timezone: 789 }],
      ['empty object', {}],
    ])('rejects %s with 400', async (_label, body) => {
      const res = await api(allToken).post(memberUrl).send(body).expect(400)
      expect(res.body.data).toEqual([])
    })

    it('says what is wrong in plain words', async () => {
      const res = await api(allToken)
        .post(memberUrl)
        .send({ ...newMember(), timezone: 'Not/A_Timezone' })
        .expect(400)
      expect(res.body.metadata.responseStatusInfo.errMsg).toMatch(/^\S+ Invalid timezone$/)
    })

    it('rejects a malformed JSON body with 400', async () => {
      await api(allToken).post(memberUrl).set('Content-Type', 'application/json').send('{"name": ').expect(400)
    })

    it('returns 409 for a duplicate email, case-insensitively, without leaking the value', async () => {
      await createMember(newMember(1))

      const res = await api(allToken)
        .post(memberUrl)
        .send({ ...newMember(2), email: 'MEMBER1@example.test' })
        .expect(409)

      expect(res.body.metadata.responseStatusInfo.errMsg).toMatch(/ Duplicate value: email$/)
      expect(JSON.stringify(res.body).toLowerCase()).not.toContain('member1@example.test')
    })

    it('returns 409 for a duplicate name', async () => {
      await createMember(newMember(1))
      await api(allToken)
        .post(memberUrl)
        .send({ ...newMember(2), name: 'Member 1' })
        .expect(409)
    })
  })

  describe('list', () => {
    it('returns an empty page with zero totals when there are no members', async () => {
      const res = await api(allToken).get(memberUrl).expect(200)
      expect(res.body.data).toEqual([])
      expect(res.body.metadata.responsePageInfo).toMatchObject({ totalItems: 0, totalPages: 0 })
    })

    it('uses default pagination when no query is given', async () => {
      for (const n of [1, 2, 3]) await createMember(newMember(n))

      const res = await api(allToken).get(memberUrl).expect(200)
      expect(res.body.data).toHaveLength(3)
      expect(res.body.metadata.responsePageInfo).toMatchObject({
        totalItems: 3,
        totalPages: 1,
        pageNumber: 1,
        perPage: 50,
      })
    })

    it('paginates in name order', async () => {
      for (const n of [3, 1, 2]) await createMember(newMember(n))

      const res = await api(allToken).get(memberUrl).query({ page: 2, limit: 1 }).expect(200)
      expect(res.body.data.map((m: { name: string }) => m.name)).toEqual(['MEMBER 2'])
      expect(res.body.metadata.responsePageInfo).toMatchObject({
        totalItems: 3,
        totalPages: 3,
        pageNumber: 2,
        perPage: 1,
      })
    })

    it('returns an empty page, not an error, past the last page', async () => {
      await createMember()

      const res = await api(allToken).get(memberUrl).query({ page: 5, limit: 1 }).expect(200)
      expect(res.body.data).toEqual([])
      expect(res.body.metadata.responsePageInfo).toMatchObject({ totalItems: 1, totalPages: 1, pageNumber: 5 })
    })

    it.each<[string, Record<string, string | number>]>([
      ['page 0', { page: 0 }],
      ['negative page', { page: -1 }],
      ['fractional page', { page: '1.5' }],
      ['limit 0', { limit: 0 }],
      ['limit above the maximum', { limit: 1001 }],
      ['non-numeric limit', { limit: 'xy' }],
    ])('rejects %s with 400', async (_label, query) => {
      await api(allToken).get(memberUrl).query(query).expect(400)
    })
  })

  describe('read', () => {
    const readAs = (token: string, id: string, query: Record<string, string> = {}) =>
      api(token).get(`${memberUrl}/${id}`).query(query)

    it('returns a member without history by default', async () => {
      const member = await createMember()
      const res = await readAs(allToken, member.id).expect(200)

      expect(res.body.data[0]).toMatchObject({ id: member.id, name: 'MEMBER 1' })
      expect(res.body.data[0].history).toEqual([])
    })

    describe('history', () => {
      it('includes the history, with resolved user names, for a caller with the audit permission', async () => {
        const member = await createMember()
        const res = await readAs(auditReaderToken, member.id, { includeHistory: 'true' }).expect(200)

        expect(res.body.data[0]).toMatchObject({ id: member.id, createdByUser: 'Integration Admin' })
        expect(res.body.data[0].history).toHaveLength(1)
        expect(res.body.data[0].history[0]).toMatchObject({ action: 'INSERT', changedBy: ACTOR_ID })
      })

      it('records history only for real changes, newest first', async () => {
        const member = await createMember()
        const url = `${memberUrl}/${member.id}`

        await api(allToken).patch(url).send({ timezone: 'America/Chicago' }).expect(200)
        await api(allToken).patch(url).send({ timezone: 'America/Chicago' }).expect(200)

        const res = await readAs(auditReaderToken, member.id, { includeHistory: 'true' }).expect(200)
        expect(res.body.data[0].history.map((h: { action: string }) => h.action)).toEqual(['UPDATE', 'INSERT'])
      })

      it('returns the member, but no history, to a caller without the audit permission', async () => {
        const member = await createMember()
        await api(allToken).patch(`${memberUrl}/${member.id}`).send({ timezone: 'America/Chicago' }).expect(200)

        const res = await readAs(allToken, member.id, { includeHistory: 'true' }).expect(200)

        expect(res.body.data[0]).toMatchObject({ id: member.id, name: 'MEMBER 1' })
        expect(res.body.data[0].history).toEqual([])
        expect(JSON.stringify(res.body)).not.toMatch(/"(INSERT|UPDATE)"/)
      })

      it('answers a caller without the audit permission exactly as if history had not been asked for', async () => {
        const member = await createMember()

        const asked = await readAs(allToken, member.id, { includeHistory: 'true' }).expect(200)
        const notAsked = await readAs(allToken, member.id).expect(200)

        expect(asked.body.data).toEqual(notAsked.body.data)
      })

      it.each<[string, Record<string, string>]>([
        ['not asked for', {}],
        ['switched off', { includeHistory: 'false' }],
      ])('is left out when it is %s, even for a caller who may see it', async (_label, query) => {
        const member = await createMember()

        const res = await readAs(auditReaderToken, member.id, query).expect(200)
        expect(res.body.data[0].history).toEqual([])
      })

      it('is decided for each caller and each request, never carried over', async () => {
        const member = await createMember()
        const asked = { includeHistory: 'true' }

        const first = await readAs(auditReaderToken, member.id, asked).expect(200)
        const second = await readAs(allToken, member.id, asked).expect(200)
        const third = await readAs(auditReaderToken, member.id, asked).expect(200)

        expect(first.body.data[0].history).toHaveLength(1)
        expect(second.body.data[0].history).toEqual([])
        expect(third.body.data[0].history).toHaveLength(1)
      })

      it('does not unlock the member itself: the audit permission alone is not enough', async () => {
        const member = await createMember()
        const auditOnly = tokenWithPermissionNames(AUDIT_READ)

        await readAs(auditOnly, member.id, { includeHistory: 'true' }).expect(403)
      })

      it('still shows who created the member to a caller without the audit permission', async () => {
        const member = await createMember()

        const res = await readAs(allToken, member.id, { includeHistory: 'true' }).expect(200)
        expect(res.body.data[0]).toMatchObject({ createdByUser: 'Integration Admin' })
      })
    })

    it.each([
      ['without the audit permission', () => allToken],
      ['with the audit permission', () => auditReaderToken],
    ])('rejects an invalid includeHistory value with 400, %s', async (_label, token) => {
      const member = await createMember()

      await readAs(token(), member.id, { includeHistory: 'maybe' }).expect(400)
    })
  })

  describe('update', () => {
    it('changes only the fields that were sent', async () => {
      const member = await createMember({ name: 'Before', email: 'before@example.test', timezone: 'America/Chicago' })

      const res = await api(allToken).patch(`${memberUrl}/${member.id}`).send({ timezone: 'UTC' }).expect(200)

      expect(res.body.data[0]).toMatchObject({
        id: member.id,
        name: 'BEFORE',
        email: 'before@example.test',
        timezone: 'UTC',
        createdBy: ACTOR_ID,
        updatedBy: ACTOR_ID,
      })
      expect(res.body.metadata.responseCrudInfo.updatedRowsCount).toBe(1)
    })

    it('can change several fields at once', async () => {
      const member = await createMember()

      const res = await api(allToken)
        .patch(`${memberUrl}/${member.id}`)
        .send({ name: 'Renamed', email: 'renamed@example.test' })
        .expect(200)

      expect(res.body.data[0]).toMatchObject({ name: 'RENAMED', email: 'renamed@example.test', timezone: 'UTC' })
    })

    it.each<[string, Json]>([
      ['an empty body', {}],
      ['an empty name', { name: '' }],
      ['an invalid email', { email: 'not-an-email' }],
      ['an unknown timezone', { timezone: 'Not/A_Timezone' }],
    ])('rejects %s with 400', async (_label, body) => {
      const member = await createMember()
      await api(allToken).patch(`${memberUrl}/${member.id}`).send(body).expect(400)
    })

    it('returns 409 when the new email belongs to another member', async () => {
      await createMember(newMember(1))
      const second = await createMember(newMember(2))

      await api(allToken).patch(`${memberUrl}/${second.id}`).send({ email: 'member1@example.test' }).expect(409)
    })
  })

  describe('delete', () => {
    it('deletes a member, and it is gone afterwards', async () => {
      const member = await createMember()

      const res = await api(allToken).delete(`${memberUrl}/${member.id}`).expect(200)
      expect(res.body.data).toEqual([])
      expect(res.body.metadata.responseCrudInfo.deletedRowsCount).toBe(1)

      const missing = await api(allToken).get(`${memberUrl}/${member.id}`).expect(404)
      expect(missing.body.metadata.responseStatusInfo.errMsg).toContain('Member not found')
      await api(allToken).delete(`${memberUrl}/${member.id}`).expect(404) // second delete
    })
  })

  describe('ids and missing records', () => {
    it.each(['not-an-id', '0', '-1', '01', '1.5', '1e3', ' 1', '9223372036854775808'])(
      'rejects the id %j with 400 on every id route',
      async (id) => {
        const url = `${memberUrl}/${encodeURIComponent(id)}`
        await api(allToken).get(url).expect(400)
        await api(allToken).patch(url).send({ name: 'X' }).expect(400)
        await api(allToken).delete(url).expect(400)
      },
    )

    it('returns 404 for a well-formed id that does not exist', async () => {
      const url = `${memberUrl}/${MISSING_ID}`

      const read = await api(allToken).get(url).expect(404)
      expect(read.body.metadata.responseStatusInfo.errMsg).toContain('Member not found')
      await api(allToken).patch(url).send({ name: 'Missing' }).expect(404)
      await api(allToken).delete(url).expect(404)
    })
  })

  describe('audit trail in the database', () => {
    it('writes one audit row per change, all attributed to the caller', async () => {
      const member = await createMember()
      await api(allToken).patch(`${memberUrl}/${member.id}`).send({ name: 'Renamed' }).expect(200)
      await api(allToken).delete(`${memberUrl}/${member.id}`).expect(200)

      // Read straight from the table: the API can no longer show a deleted member's history
      expect(await readAuditRows('members', member.id)).toEqual([
        { action: 'INSERT', changedBy: ACTOR_ID },
        { action: 'UPDATE', changedBy: ACTOR_ID },
        { action: 'DELETE', changedBy: ACTOR_ID },
      ])
    })
  })

  describe('authentication', () => {
    it('keeps the health check public', async () => {
      await request(app).get('/api/v1/tests/ping').expect(200)
    })

    it('requires a token for unknown routes under /api/v1 too', async () => {
      await request(app).get('/api/v1/does-not-exist').expect(401)
      await api(allToken).get('/api/v1/does-not-exist').expect(404)
    })

    it('rejects a missing token and sets WWW-Authenticate', async () => {
      await request(app)
        .get(memberUrl)
        .expect(401)
        .expect('WWW-Authenticate', /Bearer/)
    })

    it.each([
      ['a non-bearer scheme', 'Basic dXNlcjpwYXNz'],
      ['a token that is not a JWT', 'Bearer not-a-jwt'],
      ['an empty bearer', 'Bearer '],
    ])('rejects %s with 401', async (_label, header) => {
      await request(app).get(memberUrl).set('Authorization', header).expect(401)
    })

    it('rejects a token the auth service refuses with 401', async () => {
      await authenticated(app, testAuthTokens.invalid).get(memberUrl).expect(401)
    })

    it('rejects a token issued for another platform with 403', async () => {
      await authenticated(app, testAuthTokens.wrongPlatform).get(memberUrl).expect(403)
    })

    it('fails closed with 503 when the auth service errors', async () => {
      await authenticated(app, testAuthTokens.authDown).get(memberUrl).expect(503)
    })
  })

  describe('authorization', () => {
    const routes: readonly {
      method: 'get' | 'post' | 'patch' | 'delete'
      url: string
      action: Action
      body?: Json
    }[] = [
      { method: 'post', url: memberUrl, action: 'CREATE', body: newMember() },
      { method: 'get', url: memberUrl, action: 'READ' },
      { method: 'get', url: `${memberUrl}/1`, action: 'READ' },
      { method: 'patch', url: `${memberUrl}/1`, action: 'UPDATE', body: { name: 'X' } },
      { method: 'delete', url: `${memberUrl}/1`, action: 'DELETE' },
    ]

    const call = (method: (typeof routes)[number]['method'], url: string, token: string, body?: Json) => {
      const req = authenticated(app, token)[method](url)
      return body ? req.send(body) : req
    }

    it.each(routes)('$method $url is forbidden without any permission', async ({ method, url, body }) => {
      const res = await call(method, url, testAuthTokens.denied, body)
      expect(res.status).toBe(403)
    })

    it.each(routes)('$method $url needs exactly the $action permission', async ({ method, url, action, body }) => {
      const onlyThis = await call(method, url, tokenWithPermissionNames(PERMISSIONS[action]), body)
      expect(onlyThis.status).not.toBe(403)
      expect(onlyThis.status).not.toBe(401)

      const others = ALL_ACTIONS.filter((a) => a !== action).map((a) => PERMISSIONS[a])

      const everythingElse = await call(method, url, tokenWithPermissionNames(...others), body)
      expect(everythingElse.status).toBe(403)
    })
  })
})
