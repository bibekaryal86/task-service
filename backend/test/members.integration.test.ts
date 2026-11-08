import type { Express } from 'express'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { closeTestDatabase, initializeTestDatabase, readAuditRows, resetTestDatabase } from './support/database'
import {
  authenticated,
  memberActions,
  stubAuthService,
  testAuthTokens,
  tokenWithPermissions,
  type MemberAction,
  restoreAuthService,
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
const ACTOR_ID = '1'

type Json = Record<string, unknown>
const newMember = (n = 1): Json => ({ name: `Member ${n}`, email: `member${n}@example.test`, timezone: 'UTC' })

describe('members HTTP integration', () => {
  let app: Express

  beforeAll(async () => {
    stubAuthService()
    await initializeTestDatabase()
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

  async function createMember(body: Json = newMember()) {
    const res = await authenticated(app).post(memberUrl).send(body).expect(200)
    return res.body.data[0] as Json & { id: string }
  }

  describe('create', () => {
    it('creates a member and records the caller as creator and updater', async () => {
      const res = await authenticated(app)
        .post(memberUrl)
        .send({ name: 'Casey Member', email: 'casey@example.test', timezone: 'America/Los_Angeles' })
        .expect(200)

      expect(res.body.data).toHaveLength(1)
      expect(res.body.data[0]).toMatchObject({
        id: expect.any(String),
        name: 'Casey Member',
        email: 'casey@example.test',
        timezone: 'America/Los_Angeles',
        createdBy: ACTOR_ID,
        updatedBy: ACTOR_ID,
      })
      expect(res.body.metadata.responseCrudInfo.insertedRowsCount).toBe(1)
    })

    it('ignores id and audit fields sent by the client', async () => {
      const res = await authenticated(app)
        .post(memberUrl)
        .send({ ...newMember(), id: '77', createdBy: 999, updatedBy: 999 })
        .expect(400)

      expect(res.body.data).toEqual([])
      expect(res.body.metadata.responseStatusInfo.errMsg).toContain('"Unrecognized keys: "id", "createdBy", "updatedBy')
    })

    it.each<[string, Json]>([
      ['empty name', { ...newMember(), name: '' }],
      ['missing name', { email: 'a@example.test', timezone: 'UTC' }],
      ['missing email', { name: 'A', timezone: 'UTC' }],
      ['invalid email', { ...newMember(), email: 'not-an-email' }],
      ['unknown timezone', { ...newMember(), timezone: 'Not/A_Timezone' }],
      ['wrong types', { name: 123, email: 456, timezone: 789 }],
      ['empty object', {}],
    ])('rejects %s with 400', async (_label, body) => {
      const res = await authenticated(app).post(memberUrl).send(body).expect(400)
      expect(res.body.data).toEqual([])
    })

    it('rejects a malformed JSON body with 400', async () => {
      await authenticated(app).post(memberUrl).set('Content-Type', 'application/json').send('{"name": ').expect(400)
    })

    it('returns 409 for a duplicate email, case-insensitively, without leaking the value', async () => {
      await createMember(newMember(1))

      const res = await authenticated(app)
        .post(memberUrl)
        .send({ ...newMember(2), email: 'MEMBER1@example.test' })
        .expect(409)

      expect(JSON.stringify(res.body).toLowerCase()).not.toContain('member1@example.test')
    })

    it('returns 409 for a duplicate name', async () => {
      await createMember(newMember(1))
      await authenticated(app)
        .post(memberUrl)
        .send({ ...newMember(2), name: 'Member 1' })
        .expect(409)
    })
  })

  describe('list', () => {
    it('returns an empty page with zero totals when there are no members', async () => {
      const res = await authenticated(app).get(memberUrl).expect(200)
      expect(res.body.data).toEqual([])
      expect(res.body.metadata.responsePageInfo).toMatchObject({ totalItems: 0, totalPages: 0 })
    })

    it('uses default pagination when no query is given', async () => {
      for (const n of [1, 2, 3]) await createMember(newMember(n))

      const res = await authenticated(app).get(memberUrl).expect(200)
      expect(res.body.data).toHaveLength(3)
      expect(res.body.metadata.responsePageInfo).toMatchObject({
        totalItems: 3,
        totalPages: 1,
        pageNumber: 1,
        perPage: 100,
      })
    })

    it('paginates in name order', async () => {
      for (const n of [3, 1, 2]) await createMember(newMember(n))

      const res = await authenticated(app).get(memberUrl).query({ page: 2, limit: 1 }).expect(200)
      expect(res.body.data.map((m: { name: string }) => m.name)).toEqual(['Member 2'])
      expect(res.body.metadata.responsePageInfo).toMatchObject({
        totalItems: 3,
        totalPages: 3,
        pageNumber: 2,
        perPage: 1,
      })
    })

    it('returns an empty page, not an error, past the last page', async () => {
      await createMember()

      const res = await authenticated(app).get(memberUrl).query({ page: 5, limit: 1 }).expect(200)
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
      await authenticated(app).get(memberUrl).query(query).expect(400)
    })
  })

  describe('read', () => {
    it('returns a member without history by default', async () => {
      const member = await createMember()

      const res = await authenticated(app).get(`${memberUrl}/${member.id}`).expect(200)
      expect(res.body.data[0]).toMatchObject({ id: member.id, name: 'Member 1' })
      expect(res.body.data[0].history).toEqual([])
    })

    it('returns history with resolved user names when includeHistory=true', async () => {
      const member = await createMember()

      const res = await authenticated(app)
        .get(`${memberUrl}/${member.id}`)
        .query({ includeHistory: 'true' })
        .expect(200)

      expect(res.body.data[0]).toMatchObject({ id: member.id, createdByUser: 'Integration Admin' })
      expect(res.body.data[0].history).toHaveLength(1)
      expect(res.body.data[0].history[0]).toMatchObject({ action: 'INSERT', changedBy: ACTOR_ID })
    })

    it('records history only for real changes, newest first', async () => {
      const member = await createMember()
      const url = `${memberUrl}/${member.id}`

      await authenticated(app).patch(url).send({ timezone: 'America/Chicago' }).expect(200)
      await authenticated(app).patch(url).send({ timezone: 'America/Chicago' }).expect(200) // no-op

      const res = await authenticated(app).get(url).query({ includeHistory: 'true' }).expect(200)
      expect(res.body.data[0].history.map((h: { action: string }) => h.action)).toEqual(['UPDATE', 'INSERT'])
    })

    it('rejects an invalid includeHistory value with 400', async () => {
      const member = await createMember()
      await authenticated(app).get(`${memberUrl}/${member.id}`).query({ includeHistory: 'maybe' }).expect(400)
    })
  })

  describe('update', () => {
    it('changes only the fields that were sent', async () => {
      const member = await createMember({ name: 'Before', email: 'before@example.test', timezone: 'America/Chicago' })

      const res = await authenticated(app).patch(`${memberUrl}/${member.id}`).send({ timezone: 'UTC' }).expect(200)

      expect(res.body.data[0]).toMatchObject({
        id: member.id,
        name: 'Before',
        email: 'before@example.test',
        timezone: 'UTC',
        createdBy: ACTOR_ID,
        updatedBy: ACTOR_ID,
      })
      expect(res.body.metadata.responseCrudInfo.updatedRowsCount).toBe(1)
    })

    it('can change several fields at once', async () => {
      const member = await createMember()

      const res = await authenticated(app)
        .patch(`${memberUrl}/${member.id}`)
        .send({ name: 'Renamed', email: 'renamed@example.test' })
        .expect(200)

      expect(res.body.data[0]).toMatchObject({ name: 'Renamed', email: 'renamed@example.test', timezone: 'UTC' })
    })

    it.each<[string, Json]>([
      ['an empty body', {}],
      ['an empty name', { name: '' }],
      ['an invalid email', { email: 'not-an-email' }],
      ['an unknown timezone', { timezone: 'Not/A_Timezone' }],
    ])('rejects %s with 400', async (_label, body) => {
      const member = await createMember()
      await authenticated(app).patch(`${memberUrl}/${member.id}`).send(body).expect(400)
    })

    it('returns 409 when the new email belongs to another member', async () => {
      await createMember(newMember(1))
      const second = await createMember(newMember(2))

      await authenticated(app).patch(`${memberUrl}/${second.id}`).send({ email: 'member1@example.test' }).expect(409)
    })
  })

  describe('delete', () => {
    it('deletes a member, and it is gone afterwards', async () => {
      const member = await createMember()

      const res = await authenticated(app).delete(`${memberUrl}/${member.id}`).expect(200)
      expect(res.body.data).toEqual([])
      expect(res.body.metadata.responseCrudInfo.deletedRowsCount).toBe(1)

      const missing = await authenticated(app).get(`${memberUrl}/${member.id}`).expect(404)
      expect(missing.body.metadata.responseStatusInfo.errMsg).toContain('Member not found')
      await authenticated(app).delete(`${memberUrl}/${member.id}`).expect(404) // second delete
    })
  })

  describe('ids and missing records', () => {
    it.each(['not-an-id', '0', '-1', '01', '1.5', '1e3', ' 1', '9223372036854775808'])(
      'rejects the id %j with 400 on every id route',
      async (id) => {
        const url = `${memberUrl}/${encodeURIComponent(id)}`
        await authenticated(app).get(url).expect(400)
        await authenticated(app).patch(url).send({ name: 'X' }).expect(400)
        await authenticated(app).delete(url).expect(400)
      },
    )

    it('returns 404 for a well-formed id that does not exist', async () => {
      const url = `${memberUrl}/${MISSING_ID}`

      const read = await authenticated(app).get(url).expect(404)
      expect(read.body.metadata.responseStatusInfo.errMsg).toContain('Member not found')
      await authenticated(app).patch(url).send({ name: 'Missing' }).expect(404)
      await authenticated(app).delete(url).expect(404)
    })
  })

  describe('audit trail in the database', () => {
    it('writes one audit row per change, all attributed to the caller', async () => {
      const member = await createMember()
      await authenticated(app).patch(`${memberUrl}/${member.id}`).send({ name: 'Renamed' }).expect(200)
      await authenticated(app).delete(`${memberUrl}/${member.id}`).expect(200)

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
      await request(app).get('/api/tests/ping').expect(200)
    })

    it('requires a token for unknown routes under /api/v1 too', async () => {
      await request(app).get('/api/v1/does-not-exist').expect(401)
      await authenticated(app).get('/api/v1/does-not-exist').expect(404)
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
      action: MemberAction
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
      const onlyThis = await call(method, url, tokenWithPermissions(action), body)
      expect(onlyThis.status).not.toBe(403)
      expect(onlyThis.status).not.toBe(401)

      const everythingElse = await call(
        method,
        url,
        tokenWithPermissions(...memberActions.filter((a) => a !== action)),
        body,
      )
      expect(everythingElse.status).toBe(403)
    })

    it('lets a read-only user read but not write', async () => {
      await authenticated(app, testAuthTokens.readOnly).get(memberUrl).expect(200)
      await authenticated(app, testAuthTokens.readOnly).post(memberUrl).send(newMember()).expect(403)
      await authenticated(app, testAuthTokens.readOnly).patch(`${memberUrl}/1`).send({ name: 'X' }).expect(403)
      await authenticated(app, testAuthTokens.readOnly).delete(`${memberUrl}/1`).expect(403)
    })

    it('does not create anything when the permission check fails', async () => {
      await authenticated(app, testAuthTokens.readOnly).post(memberUrl).send(newMember()).expect(403)

      const res = await authenticated(app).get(memberUrl).expect(200)
      expect(res.body.data).toEqual([])
    })
  })
})
