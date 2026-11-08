import type { Express } from 'express'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { closeTestDatabase, initializeTestDatabase, resetTestDatabase } from './support/database'
import {
  authenticated,
  restoreAuthService,
  stubAuthService,
  testAuthTokens,
  tokenWithPermissionNames,
} from './support/security'
import { seedConfig, seedInstance, seedLog, seedMember, seedTask } from './support/seed'

vi.mock('@/database/drizzle', async () => {
  const { getTestDatabase } = await import('./support/database')
  return {
    db: getTestDatabase(),
    isDbReady: async () => true,
  }
})

const logsUrl = '/api/v1/notification-logs'
const READ_PERMISSION = 'TASKSVC_NOTIFICATION_LOG_READ'

type Query = Record<string, string | number>
type LogRow = { id: string } & Record<string, unknown>

describe('notification logs HTTP integration', () => {
  let app: Express
  let readerToken: string

  beforeAll(async () => {
    stubAuthService()
    readerToken = tokenWithPermissionNames(READ_PERMISSION)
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

  const readLogs = (query: Query = {}) => authenticated(app, readerToken).get(logsUrl).query(query)
  const ids = (res: { body: { data: LogRow[] } }) => res.body.data.map((row) => row.id)

  /**
   * Two tasks, three instances, two configs and five logs, newest first: l5, l4, l3, l2, l1.
   *
   *   log  type       status     task   instance  config  recipient  sent_at
   *   l1   automatic  sent       task1  i1        c1      A          03-01
   *   l2   automatic  failed     task1  i2        c1      A          03-02  (3 attempts, provider body stored)
   *   l3   manual     sent       task1  i1        -       B          03-03
   *   l4   automatic  pending    task2  i3        c2      B          03-04
   *   l5   manual     cancelled  task2  i3        -       A          03-05
   */
  async function seedFixture() {
    const a = await seedMember(1)
    const b = await seedMember(2)
    const task1 = await seedTask(a, 'Task 1')
    const task2 = await seedTask(b, 'Task 2')
    const i1 = await seedInstance(task1, a, '2026-03-10T09:00:00Z')
    const i2 = await seedInstance(task1, a, '2026-03-17T09:00:00Z')
    const i3 = await seedInstance(task2, b, '2026-03-10T09:00:00Z')
    const c1 = await seedConfig(task1, '1 day')
    const c2 = await seedConfig(task2, '0 seconds')

    const l1 = await seedLog({
      type: 'automatic',
      status: 'sent',
      taskId: task1,
      instanceId: i1,
      configId: c1,
      recipientId: a,
      sentAt: '2026-03-01T08:00:00Z',
      messageDetails: 'Reminder: Task 1',
    })
    const l2 = await seedLog({
      type: 'automatic',
      status: 'failed',
      taskId: task1,
      instanceId: i2,
      configId: c1,
      recipientId: a,
      sentAt: '2026-03-02T08:00:00Z',
      messageDetails: 'Reminder: Task 1',
      attemptCount: 3,
      errorDetails: 'Email API returned HTTP 502',
      providerResponse: 'secret-provider-body',
    })
    const l3 = await seedLog({
      type: 'manual',
      status: 'sent',
      taskId: task1,
      instanceId: i1,
      recipientId: b,
      sentAt: '2026-03-03T08:00:00Z',
      messageDetails: 'Reminder: Task 1',
    })
    const l4 = await seedLog({
      type: 'automatic',
      status: 'pending',
      taskId: task2,
      instanceId: i3,
      configId: c2,
      recipientId: b,
      sentAt: '2026-03-04T08:00:00Z',
    })
    const l5 = await seedLog({
      type: 'manual',
      status: 'cancelled',
      taskId: task2,
      instanceId: i3,
      recipientId: a,
      sentAt: '2026-03-05T08:00:00Z',
    })

    return { a, b, task1, task2, i1, i2, i3, c1, c2, l1, l2, l3, l4, l5 }
  }

  describe('listing and ordering', () => {
    it('returns an empty page with zero totals when there are no logs', async () => {
      const res = await readLogs().expect(200)
      expect(res.body.data).toEqual([])
      expect(res.body.metadata.responsePageInfo).toMatchObject({ totalItems: 0, totalPages: 0 })
    })

    it('returns every log, newest first, with default pagination', async () => {
      const f = await seedFixture()

      const res = await readLogs().expect(200)
      expect(ids(res)).toEqual([f.l5, f.l4, f.l3, f.l2, f.l1])
      expect(res.body.metadata.responsePageInfo).toMatchObject({
        totalItems: 5,
        totalPages: 1,
        pageNumber: 1,
        perPage: 100,
      })
    })

    it('breaks ties on identical send times by id, newest first', async () => {
      const a = await seedMember(1)
      const task = await seedTask(a)
      const instance = await seedInstance(task, a)
      const sentAt = '2026-03-01T08:00:00Z'
      const first = await seedLog({ taskId: task, instanceId: instance, recipientId: a, sentAt })
      const second = await seedLog({ taskId: task, instanceId: instance, recipientId: a, sentAt })

      const res = await readLogs().expect(200)
      expect(ids(res)).toEqual([second, first])
    })
  })

  describe('response shape', () => {
    it('maps an automatic, failed log completely', async () => {
      const f = await seedFixture()

      const res = await readLogs({ taskInstanceId: f.i2 }).expect(200)
      expect(res.body.data).toHaveLength(1)
      expect(res.body.data[0]).toMatchObject({
        id: f.l2,
        notificationConfigId: f.c1,
        taskId: f.task1,
        taskInstanceId: f.i2,
        notificationType: 'automatic',
        recipientMemberId: f.a,
        status: 'failed',
        attemptCount: 3,
        errorDetails: 'Email API returned HTTP 502',
        messageDetails: 'Reminder: Task 1',
        sentAt: '2026-03-02T08:00:00.000Z',
      })
    })

    it('returns an empty config id for a manual log', async () => {
      const f = await seedFixture()

      const res = await readLogs({ type: 'manual', taskId: f.task1 }).expect(200)
      expect(res.body.data[0]).toMatchObject({ id: f.l3, notificationType: 'manual', notificationConfigId: '' })
    })

    it('never exposes the provider response', async () => {
      const f = await seedFixture()

      const res = await readLogs({ taskInstanceId: f.i2 }).expect(200)
      expect(res.body.data[0]).not.toHaveProperty('providerResponse')
      expect(JSON.stringify(res.body)).not.toContain('secret-provider-body')

      const all = await readLogs().expect(200)
      expect(JSON.stringify(all.body)).not.toContain('secret-provider-body')
    })
  })

  describe('filters', () => {
    it.each<
      [string, (f: Awaited<ReturnType<typeof seedFixture>>) => Query, (keys: Record<string, string>) => string[]]
    >([
      ['task 1', (f) => ({ taskId: f.task1 }), (k) => [k.l3!, k.l2!, k.l1!]],
      ['task 2', (f) => ({ taskId: f.task2 }), (k) => [k.l5!, k.l4!]],
      ['instance 1', (f) => ({ taskInstanceId: f.i1 }), (k) => [k.l3!, k.l1!]],
      ['instance 3', (f) => ({ taskInstanceId: f.i3 }), (k) => [k.l5!, k.l4!]],
      ['config 1', (f) => ({ notificationConfigId: f.c1 }), (k) => [k.l2!, k.l1!]],
      ['config 2', (f) => ({ notificationConfigId: f.c2 }), (k) => [k.l4!]],
      ['recipient A', (f) => ({ recipientMemberId: f.a }), (k) => [k.l5!, k.l2!, k.l1!]],
      ['recipient B', (f) => ({ recipientMemberId: f.b }), (k) => [k.l4!, k.l3!]],
      ['type manual', () => ({ type: 'manual' }), (k) => [k.l5!, k.l3!]],
      ['type automatic', () => ({ type: 'automatic' }), (k) => [k.l4!, k.l2!, k.l1!]],
      ['status sent', () => ({ status: 'sent' }), (k) => [k.l3!, k.l1!]],
      ['status failed', () => ({ status: 'failed' }), (k) => [k.l2!]],
      ['status pending', () => ({ status: 'pending' }), (k) => [k.l4!]],
      ['status cancelled', () => ({ status: 'cancelled' }), (k) => [k.l5!]],
    ])('filters by %s', async (_label, query, expected) => {
      const f = await seedFixture()
      const wanted = expected(f)

      const res = await readLogs(query(f)).expect(200)
      expect(ids(res)).toEqual(wanted)
      expect(res.body.metadata.responsePageInfo.totalItems).toBe(wanted.length) // totals follow the filter
    })

    it('applies sentFrom and sentTo as inclusive bounds', async () => {
      const f = await seedFixture()

      const from = await readLogs({ sentFrom: '2026-03-04T08:00:00Z' }).expect(200)
      expect(ids(from)).toEqual([f.l5, f.l4])

      const to = await readLogs({ sentTo: '2026-03-02T08:00:00Z' }).expect(200)
      expect(ids(to)).toEqual([f.l2, f.l1])

      const range = await readLogs({ sentFrom: '2026-03-02T08:00:00Z', sentTo: '2026-03-04T08:00:00Z' }).expect(200)
      expect(ids(range)).toEqual([f.l4, f.l3, f.l2])
    })

    it('combines filters with AND', async () => {
      const f = await seedFixture()

      const sentAutomatic = await readLogs({ type: 'automatic', status: 'sent' }).expect(200)
      expect(ids(sentAutomatic)).toEqual([f.l1])

      const task2ForB = await readLogs({ taskId: f.task2, recipientMemberId: f.b }).expect(200)
      expect(ids(task2ForB)).toEqual([f.l4])

      const none = await readLogs({ taskId: f.task1, status: 'cancelled' }).expect(200)
      expect(none.body.data).toEqual([])
      expect(none.body.metadata.responsePageInfo.totalItems).toBe(0)
    })

    it('returns an empty page, not an error, for well-formed ids that match nothing', async () => {
      await seedFixture()

      const res = await readLogs({ taskId: '999999' }).expect(200)
      expect(res.body.data).toEqual([])
    })

    it('returns an empty page when sentFrom is after sentTo', async () => {
      await seedFixture()

      const res = await readLogs({ sentFrom: '2026-04-01T00:00:00Z', sentTo: '2026-03-01T00:00:00Z' }).expect(200)
      expect(res.body.data).toEqual([])
    })
  })

  describe('pagination', () => {
    it('pages through the logs in order', async () => {
      const f = await seedFixture()

      const page1 = await readLogs({ page: 1, limit: 2 }).expect(200)
      const page2 = await readLogs({ page: 2, limit: 2 }).expect(200)
      const page3 = await readLogs({ page: 3, limit: 2 }).expect(200)

      expect(ids(page1)).toEqual([f.l5, f.l4])
      expect(ids(page2)).toEqual([f.l3, f.l2])
      expect(ids(page3)).toEqual([f.l1])
      expect(page2.body.metadata.responsePageInfo).toMatchObject({
        totalItems: 5,
        totalPages: 3,
        pageNumber: 2,
        perPage: 2,
      })
    })

    it('paginates within a filtered result', async () => {
      const f = await seedFixture()

      const res = await readLogs({ type: 'automatic', page: 2, limit: 2 }).expect(200)
      expect(ids(res)).toEqual([f.l1])
      expect(res.body.metadata.responsePageInfo).toMatchObject({ totalItems: 3, totalPages: 2 })
    })

    it('returns an empty page, not an error, past the last page', async () => {
      await seedFixture()

      const res = await readLogs({ page: 9, limit: 2 }).expect(200)
      expect(res.body.data).toEqual([])
      expect(res.body.metadata.responsePageInfo).toMatchObject({ totalItems: 5, totalPages: 3, pageNumber: 9 })
    })
  })

  describe('validation', () => {
    it.each<[string, Query]>([
      ['page 0', { page: 0 }],
      ['a negative page', { page: -1 }],
      ['a fractional page', { page: '1.5' }],
      ['limit 0', { limit: 0 }],
      ['a limit above the maximum', { limit: 1001 }],
      ['a non-numeric limit', { limit: 'xy' }],
      ['a malformed taskId', { taskId: 'abc' }],
      ['a zero taskId', { taskId: '0' }],
      ['a negative taskId', { taskId: '-1' }],
      ['a taskId beyond the bigint range', { taskId: '9223372036854775808' }],
      ['a malformed taskInstanceId', { taskInstanceId: 'abc' }],
      ['a malformed notificationConfigId', { notificationConfigId: 'abc' }],
      ['a malformed recipientMemberId', { recipientMemberId: 'abc' }],
      ['an unknown type', { type: 'sms' }],
      ['an unknown status', { status: 'delivered' }],
      ['a type in the wrong case', { type: 'MANUAL' }],
      ['a date without a time', { sentFrom: '2026-03-01' }],
      ['a non-date sentTo', { sentTo: 'yesterday' }],
    ])('rejects %s with 400', async (_label, query) => {
      const res = await readLogs(query).expect(400)
      expect(res.body.data).toEqual([])
    })

    it('rejects a repeated query key with 400', async () => {
      await authenticated(app, readerToken).get(`${logsUrl}?taskId=1&taskId=2`).expect(400)
    })
  })

  describe('read-only API', () => {
    it.each(['post', 'patch', 'delete'] as const)('does not support %s', async (method) => {
      await authenticated(app, readerToken)[method](logsUrl).expect(404)
    })
  })

  describe('authentication and authorization', () => {
    it('rejects a missing token with 401 and sets WWW-Authenticate', async () => {
      await request(app)
        .get(logsUrl)
        .expect(401)
        .expect('WWW-Authenticate', /Bearer/)
    })

    it('rejects a token the auth service refuses with 401', async () => {
      await authenticated(app, testAuthTokens.invalid).get(logsUrl).expect(401)
    })

    it('rejects a token issued for another platform with 403', async () => {
      await authenticated(app, testAuthTokens.wrongPlatform).get(logsUrl).expect(403)
    })

    it('fails closed with 503 when the auth service errors', async () => {
      await authenticated(app, testAuthTokens.authDown).get(logsUrl).expect(503)
    })

    it('rejects a valid user without any permission with 403', async () => {
      await authenticated(app, testAuthTokens.denied).get(logsUrl).expect(403)
    })

    it('rejects a user whose permissions belong to another resource with 403', async () => {
      await authenticated(app, testAuthTokens.member).get(logsUrl).expect(403) // has every member permission
    })

    it('rejects a user with a similar permission name with 403', async () => {
      const token = tokenWithPermissionNames('TASKSVC_NOTIFICATION_CONFIG_READ', 'TASKSVC_TASK_READ')
      await authenticated(app, token).get(logsUrl).expect(403)
    })

    it('does not leak any data to a rejected caller', async () => {
      await seedFixture()

      const res = await authenticated(app, testAuthTokens.denied).get(logsUrl).expect(403)
      expect(res.body.data ?? []).toEqual([])
    })

    it('allows a user with exactly the log read permission', async () => {
      await readLogs().expect(200)
    })
  })
})
