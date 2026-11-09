import type { Express } from 'express'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { closeTestDatabase, initializeTestDatabase, readAuditRows, resetTestDatabase } from './support/database'
import {
  authenticated,
  restoreAuthService,
  stubAuthService,
  testAuthTokens,
  tokenWithPermissionNames,
} from './support/security'
import { seedInstance, seedLog, seedMember, seedTask } from './support/seed'

vi.mock('@/database/drizzle', async () => {
  const { getTestDatabase } = await import('./support/database')
  return {
    db: getTestDatabase(),
    isDbReady: async () => true,
  }
})

const ACTOR_ID = '1' // profile id returned by the stubbed auth service
const MISSING_ID = '999999'
const BAD_IDS = ['abc', '0', '-1', '01', '1.5', '9223372036854775808']

const PERMISSIONS = {
  READ: 'TASKSVC_NOTIFICATION_CONFIG_READ',
  CREATE: 'TASKSVC_NOTIFICATION_CONFIG_CREATE',
  UPDATE: 'TASKSVC_NOTIFICATION_CONFIG_UPDATE',
  DELETE: 'TASKSVC_NOTIFICATION_CONFIG_DELETE',
} as const
type Action = keyof typeof PERMISSIONS
const ALL_ACTIONS = Object.keys(PERMISSIONS) as Action[]

const LEAD_TIMES = ['00:00:00', '00:15:00', '01:00:00', '02:00:00', '1 day', '2 days', '7 days'] as const

type Json = Record<string, unknown>
type Config = { id: string } & Json

const configsUrl = (taskId: string) => `/api/v1/tasks/${taskId}/notification-configs`
const configUrl = (taskId: string, configId: string) => `${configsUrl(taskId)}/${configId}`

describe('notification configs HTTP integration', () => {
  let app: Express
  let allToken: string // every config permission

  beforeAll(async () => {
    stubAuthService()
    allToken = tokenWithPermissionNames(...ALL_ACTIONS.map((a) => PERMISSIONS[a]))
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

  const api = () => authenticated(app, allToken)

  /** A task with an assignee, inserted directly. n keeps member names and emails unique. */
  async function seedBase(n = 1) {
    const member = await seedMember(n)
    const task = await seedTask(member, `Task ${n}`)
    return { member, task }
  }

  async function createConfig(taskId: string, body: Json = {}): Promise<Config> {
    const res = await api().post(configsUrl(taskId)).send(body).expect(200)
    return res.body.data[0] as Config
  }

  const listConfigs = async (taskId: string) => {
    const res = await api().get(configsUrl(taskId)).expect(200)
    return res.body.data as Config[]
  }

  describe('create', () => {
    it('creates a config and records the caller', async () => {
      const { task } = await seedBase()

      const res = await api()
        .post(configsUrl(task))
        .send({ leadTime: '1 day', sendTime: '09:30:00', isActive: false })
        .expect(200)

      expect(res.body.data).toHaveLength(1)
      expect(res.body.data[0]).toMatchObject({
        id: expect.any(String),
        taskId: task,
        leadTime: '1 day',
        sendTime: '09:30:00',
        isActive: false,
        createdBy: ACTOR_ID,
        updatedBy: ACTOR_ID,
      })
      expect(res.body.metadata.responseCrudInfo.insertedRowsCount).toBe(1)
    })

    it.each(LEAD_TIMES)('accepts and returns the lead time %j unchanged', async (leadTime) => {
      const { task } = await seedBase()

      const config = await createConfig(task, { leadTime: leadTime, sendTime: '08:00:00', isActive: true })
      expect(config.leadTime).toBe(leadTime)
    })

    it.each([
      ['00:00', '00:00:00'],
      ['07:05:09', '07:05:09'],
      ['23:59', '23:59:00'],
      ['23:59:59', '23:59:59'],
    ])('accepts the send time %j and stores it as %j', async (sendTime, stored) => {
      const { task } = await seedBase()

      const config = await createConfig(task, { leadTime: '1 day', sendTime: sendTime, isActive: true })
      expect(config.sendTime).toBe(stored)
    })

    it('ignores id, taskId and audit fields sent by the client', async () => {
      const first = await seedBase(1)
      const second = await seedBase(2)

      const res = await api()
        .post(configsUrl(first.task))
        .send({
          id: '77',
          taskId: second.task,
          createdBy: 999,
          updatedBy: 999,
          leadTime: '2 days',
          sendTime: '00:00:00',
          isActive: true,
        })
        .expect(400)

      expect(res.body.data).toEqual([])
      expect(res.body.metadata.responseStatusInfo.errMsg).toContain(
        '"Unrecognized keys: "id", "taskId", "createdBy", "updatedBy"',
      )

      expect(await listConfigs(second.task)).toEqual([])
    })

    it('returns 404 when the task does not exist', async () => {
      const res = await api()
        .post(configsUrl(MISSING_ID))
        .send({ leadTime: '2 days', sendTime: '00:00:00', isActive: true })
        .expect(404)
      expect(res.body.metadata.responseStatusInfo.errMsg).toContain('Task not found')
    })

    it.each<[string, Json]>([
      ['an unknown lead time', { leadTime: '13 days' }],
      ['a lead time that is a readable key', { leadTime: '2_hours' }],
      ['an ISO duration as the lead time', { leadTime: 'PT2H' }],
      ['a numeric lead time', { leadTime: 2 }],
      ['an hour above 23', { sendTime: '25:00' }],
      ['minutes above 59', { sendTime: '08:60' }],
      ['a send time with text', { sendTime: '8am' }],
      ['an empty send time', { sendTime: '' }],
      ['a numeric send time', { sendTime: 800 }],
      ['a non-boolean isActive', { isActive: 'yes' }],
    ])('rejects %s with 400', async (_label, body) => {
      const { task } = await seedBase()

      const res = await api().post(configsUrl(task)).send(body).expect(400)
      expect(res.body.data).toEqual([])
      expect(await listConfigs(task)).toEqual([]) // nothing was written
    })

    it('rejects a malformed JSON body with 400', async () => {
      const { task } = await seedBase()
      await api().post(configsUrl(task)).set('Content-Type', 'application/json').send('{"leadTime": ').expect(400)
    })

    it.each(BAD_IDS)('rejects the task id %j with 400', async (id) => {
      await api()
        .post(configsUrl(encodeURIComponent(id)))
        .send({})
        .expect(400)
    })

    describe('uniqueness of lead time and send time per task', () => {
      it('returns 409 for the same lead time and send time on the same task', async () => {
        const { task } = await seedBase()
        await createConfig(task, { leadTime: '1 day', sendTime: '08:00:00', isActive: true })

        const res = await api()
          .post(configsUrl(task))
          .send({ leadTime: '1 day', sendTime: '08:00:00', isActive: true })
          .expect(409)
        expect(JSON.stringify(res.body)).not.toContain('Key (')
      })

      it('treats 08:00 and 08:00:00 as the same send time', async () => {
        const { task } = await seedBase()
        await createConfig(task, { leadTime: '1 day', sendTime: '08:00:00', isActive: true })

        await api().post(configsUrl(task)).send({ leadTime: '1 day', sendTime: '08:00', isActive: true }).expect(409)
      })

      it('allows the same lead time with a different send time, and the reverse', async () => {
        const { task } = await seedBase()
        await createConfig(task, { leadTime: '1 day', sendTime: '08:00:00', isActive: true })
        await createConfig(task, { leadTime: '1 day', sendTime: '10:00:00', isActive: true })
        await createConfig(task, { leadTime: '2 days', sendTime: '08:00:00', isActive: true })

        expect(await listConfigs(task)).toHaveLength(3)
      })

      it('allows the same lead time and send time on different tasks', async () => {
        const first = await seedBase(1)
        const second = await seedBase(2)

        await createConfig(first.task, { leadTime: '1 day', sendTime: '08:00:00', isActive: true })
        await createConfig(second.task, { leadTime: '1 day', sendTime: '08:00:00', isActive: true })
      })
    })
  })

  describe('read', () => {
    it('returns an empty list for a task without configs', async () => {
      const { task } = await seedBase()

      const res = await api().get(configsUrl(task)).expect(200)
      expect(res.body.data).toEqual([])
    })

    it('returns the configs ordered by lead time, then send time', async () => {
      const { task } = await seedBase()
      for (const leadTime of ['7 days', '00:15:00', '2 days', '00:00:00', '1 day', '02:00:00', '01:00:00']) {
        await createConfig(task, { leadTime, sendTime: '08:00:00', isActive: true })
      }
      await createConfig(task, { leadTime: '1 day', sendTime: '06:00:00', isActive: true })

      const configs = await listConfigs(task)
      expect(configs.map((c) => [c.leadTime, c.sendTime])).toEqual([
        ['00:00:00', '08:00:00'],
        ['00:15:00', '08:00:00'],
        ['01:00:00', '08:00:00'],
        ['02:00:00', '08:00:00'],
        ['1 day', '06:00:00'],
        ['1 day', '08:00:00'],
        ['2 days', '08:00:00'],
        ['7 days', '08:00:00'],
      ])
    })

    it('includes inactive configs', async () => {
      const { task } = await seedBase()
      await createConfig(task, { leadTime: '1 day', sendTime: '00:00:00', isActive: false })
      await createConfig(task, { leadTime: '2 days', sendTime: '00:00:00', isActive: true })

      const configs = await listConfigs(task)
      expect(configs.map((c) => c.isActive)).toEqual([false, true])
    })

    it('returns only the configs of the requested task', async () => {
      const first = await seedBase(1)
      const second = await seedBase(2)
      const mine = await createConfig(first.task, { leadTime: '1 day', sendTime: '00:00:00', isActive: true })
      await createConfig(second.task, { leadTime: '2 days', sendTime: '00:00:00', isActive: true })

      const configs = await listConfigs(first.task)
      expect(configs.map((c) => c.id)).toEqual([mine.id])
    })

    it('returns 404 when the task does not exist', async () => {
      const res = await api().get(configsUrl(MISSING_ID)).expect(404)
      expect(res.body.metadata.responseStatusInfo.errMsg).toContain('Task not found')
    })

    it.each(BAD_IDS)('rejects the task id %j with 400', async (id) => {
      await api()
        .get(configsUrl(encodeURIComponent(id)))
        .expect(400)
    })
  })

  describe('update', () => {
    it('changes only the fields that were sent', async () => {
      const { task } = await seedBase()
      const config = await createConfig(task, { leadTime: '1 day', sendTime: '09:00:00', isActive: true })

      const res = await api().patch(configUrl(task, config.id)).send({ leadTime: '2 days' }).expect(200)

      expect(res.body.data[0]).toMatchObject({
        id: config.id,
        taskId: task,
        leadTime: '2 days',
        sendTime: '09:00:00',
        isActive: true,
        createdBy: ACTOR_ID,
        updatedBy: ACTOR_ID,
      })
      expect(res.body.metadata.responseCrudInfo.updatedRowsCount).toBe(1)
    })

    it('can change every field at once', async () => {
      const { task } = await seedBase()
      const config = await createConfig(task, { leadTime: '1 day', sendTime: '09:00:00', isActive: true })

      const res = await api()
        .patch(configUrl(task, config.id))
        .send({ leadTime: '7 days', sendTime: '18:45', isActive: false })
        .expect(200)

      expect(res.body.data[0]).toMatchObject({ leadTime: '7 days', sendTime: '18:45:00', isActive: false })
    })

    it('deactivates and reactivates a config', async () => {
      const { task } = await seedBase()
      const config = await createConfig(task, { leadTime: '1 day', sendTime: '09:00:00', isActive: true })

      const off = await api().patch(configUrl(task, config.id)).send({ isActive: false }).expect(200)
      expect(off.body.data[0].isActive).toBe(false)

      const on = await api().patch(configUrl(task, config.id)).send({ isActive: true }).expect(200)
      expect(on.body.data[0].isActive).toBe(true)
    })

    it('accepts an update that changes nothing', async () => {
      const { task } = await seedBase()
      const config = await createConfig(task, { leadTime: '1 day', sendTime: '08:00:00', isActive: true })

      await api().patch(configUrl(task, config.id)).send({ leadTime: '1 day', sendTime: '08:00:00' }).expect(200)
    })

    it('cannot move a config to another task', async () => {
      const first = await seedBase(1)
      const second = await seedBase(2)
      const config = await createConfig(first.task, { leadTime: '1 day', sendTime: '09:00:00', isActive: true })

      const res = await api()
        .patch(configUrl(first.task, config.id))
        .send({ taskId: second.task, isActive: false })
        .expect(400)

      expect(res.body.data).toEqual([])
      expect(res.body.metadata.responseStatusInfo.errMsg).toContain('"Unrecognized key: "taskId"')
    })

    it('returns 409 when the new values collide with another config of the task', async () => {
      const { task } = await seedBase()
      await createConfig(task, { leadTime: '1 day', sendTime: '08:00:00', isActive: true })
      const other = await createConfig(task, { leadTime: '2 days', sendTime: '08:00:00', isActive: true })

      await api().patch(configUrl(task, other.id)).send({ leadTime: '1 day' }).expect(409)

      const unchanged = (await listConfigs(task)).find((c) => c.id === other.id)
      expect(unchanged?.leadTime).toBe('2 days')
    })

    it.each<[string, Json]>([
      ['an empty body', {}],
      ['a body with only unknown fields', { taskId: '1', createdBy: 1 }],
      ['an unknown lead time', { leadTime: '13 days', sendTime: '00:00:00', isActive: true }],
      ['a lead time that is a readable key', { leadTime: '2_hours', sendTime: '00:00:00', isActive: true }],
      ['an invalid send time', { leadTime: '2 days', sendTime: '25:00:00', isActive: true }],
      ['an empty send time', { leadTime: '2 days', sendTime: '', isActive: true }],
      ['a non-boolean isActive', { leadTime: '2 days', sendTime: '00:00:00', isActive: 'yes' }],
    ])('rejects %s with 400', async (_label, body) => {
      const { task } = await seedBase()
      const config = await createConfig(task, { leadTime: '1 day', sendTime: '00:00:00', isActive: true })

      await api().patch(configUrl(task, config.id)).send(body).expect(400)
      expect((await listConfigs(task))[0]).toMatchObject({ leadTime: '1 day' })
    })

    it('does not touch a config through the wrong task', async () => {
      const first = await seedBase(1)
      const second = await seedBase(2)
      const config = await createConfig(first.task, { leadTime: '1 day', sendTime: '00:00:00', isActive: true })

      const res = await api().patch(configUrl(second.task, config.id)).send({ leadTime: '2 days' }).expect(404)
      expect(res.body.metadata.responseStatusInfo.errMsg).toContain('Notification config not found')
      expect((await listConfigs(first.task))[0]).toMatchObject({ leadTime: '1 day' })
    })

    it('returns 404 for a config or task that does not exist', async () => {
      const { task } = await seedBase()
      const config = await createConfig(task, { leadTime: '1 day', sendTime: '00:00:00', isActive: true })

      await api().patch(configUrl(task, MISSING_ID)).send({ isActive: false }).expect(404)
      await api().patch(configUrl(MISSING_ID, config.id)).send({ isActive: false }).expect(404)
    })

    it.each(BAD_IDS)('rejects the id %j with 400', async (id) => {
      const { task } = await seedBase()
      const config = await createConfig(task, { leadTime: '1 day', sendTime: '00:00:00', isActive: true })

      await api()
        .patch(configUrl(task, encodeURIComponent(id)))
        .send({ isActive: false })
        .expect(400)
      await api()
        .patch(configUrl(encodeURIComponent(id), config.id))
        .send({ isActive: false })
        .expect(400)
    })
  })

  describe('delete', () => {
    it('deletes a config, and it is gone afterwards', async () => {
      const { task } = await seedBase()
      const config = await createConfig(task, { leadTime: '1 day', sendTime: '00:00:00', isActive: true })

      const res = await api().delete(configUrl(task, config.id)).expect(200)
      expect(res.body.data).toEqual([])
      expect(res.body.metadata.responseCrudInfo.deletedRowsCount).toBe(1)

      expect(await listConfigs(task)).toEqual([])
      await api().delete(configUrl(task, config.id)).expect(404) // second delete
    })

    it('deletes only the requested config', async () => {
      const { task } = await seedBase()
      const keep = await createConfig(task, { leadTime: '1 day', sendTime: '00:00:00', isActive: true })
      const remove = await createConfig(task, { leadTime: '2 days', sendTime: '00:00:00', isActive: true })

      await api().delete(configUrl(task, remove.id)).expect(200)
      expect((await listConfigs(task)).map((c) => c.id)).toEqual([keep.id])
    })

    it('does not delete a config through the wrong task', async () => {
      const first = await seedBase(1)
      const second = await seedBase(2)
      const config = await createConfig(first.task, { leadTime: '1 day', sendTime: '00:00:00', isActive: true })

      const res = await api().delete(configUrl(second.task, config.id)).expect(404)
      expect(res.body.metadata.responseStatusInfo.errMsg).toContain('Notification config not found')
      expect(await listConfigs(first.task)).toHaveLength(1)
    })

    it('returns 404 for a config or task that does not exist', async () => {
      const { task } = await seedBase()
      await api().delete(configUrl(task, MISSING_ID)).expect(404)
      await api().delete(configUrl(MISSING_ID, MISSING_ID)).expect(404)
    })

    it('returns 409 and keeps the config once notification logs refer to it', async () => {
      const { member, task } = await seedBase()
      const config = await createConfig(task, { leadTime: '1 day', sendTime: '08:00:00', isActive: true })
      const instance = await seedInstance(task, member)
      await seedLog({
        type: 'automatic',
        taskId: task,
        instanceId: instance,
        configId: config.id,
        recipientId: member,
      })

      await api().delete(configUrl(task, config.id)).expect(409)
      expect(await listConfigs(task)).toHaveLength(1)

      // the supported way to retire it
      const retired = await api().patch(configUrl(task, config.id)).send({ isActive: false }).expect(200)
      expect(retired.body.data[0].isActive).toBe(false)
    })

    it.each(BAD_IDS)('rejects the id %j with 400', async (id) => {
      const { task } = await seedBase()
      const config = await createConfig(task, { leadTime: '1 day', sendTime: '08:00:00', isActive: true })

      await api()
        .delete(configUrl(task, encodeURIComponent(id)))
        .expect(400)
      await api()
        .delete(configUrl(encodeURIComponent(id), config.id))
        .expect(400)
    })
  })

  describe('audit trail in the database', () => {
    it('writes one audit row per real change, all attributed to the caller', async () => {
      const { task } = await seedBase()
      const config = await createConfig(task, { leadTime: '1 day', sendTime: '08:00:00', isActive: true })
      await api().patch(configUrl(task, config.id)).send({ leadTime: '2 days' }).expect(200)
      await api().patch(configUrl(task, config.id)).send({ leadTime: '2 days' }).expect(200) // no-op
      await api().delete(configUrl(task, config.id)).expect(200)

      expect(await readAuditRows('notification_configs', config.id)).toEqual([
        { action: 'INSERT', changedBy: ACTOR_ID },
        { action: 'UPDATE', changedBy: ACTOR_ID },
        { action: 'DELETE', changedBy: ACTOR_ID },
      ])
    })
  })

  describe('authentication', () => {
    it('rejects a missing token with 401 and sets WWW-Authenticate', async () => {
      await request(app)
        .get(configsUrl('1'))
        .expect(401)
        .expect('WWW-Authenticate', /Bearer/)
      await request(app).post(configsUrl('1')).send({}).expect(401)
      await request(app).patch(configUrl('1', '1')).send({ isActive: false }).expect(401)
      await request(app).delete(configUrl('1', '1')).expect(401)
    })

    it('rejects a token the auth service refuses with 401', async () => {
      await authenticated(app, testAuthTokens.invalid).get(configsUrl('1')).expect(401)
    })

    it('rejects a token issued for another platform with 403', async () => {
      await authenticated(app, testAuthTokens.wrongPlatform).get(configsUrl('1')).expect(403)
    })

    it('fails closed with 503 when the auth service errors', async () => {
      await authenticated(app, testAuthTokens.authDown).get(configsUrl('1')).expect(503)
    })
  })

  describe('authorization', () => {
    const routes: readonly {
      method: 'get' | 'post' | 'patch' | 'delete'
      url: string
      action: Action
      body?: Json
    }[] = [
      { method: 'post', url: configsUrl('1'), action: 'CREATE', body: {} },
      { method: 'get', url: configsUrl('1'), action: 'READ' },
      { method: 'patch', url: configUrl('1', '1'), action: 'UPDATE', body: { isActive: false } },
      { method: 'delete', url: configUrl('1', '1'), action: 'DELETE' },
    ]

    // Tokens are registered with the stubbed auth service, so build them inside the test, not in the table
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
      expect(onlyThis.status).not.toBe(401)
      expect(onlyThis.status).not.toBe(403)

      const others = ALL_ACTIONS.filter((a) => a !== action).map((a) => PERMISSIONS[a])
      const everythingElse = await call(method, url, tokenWithPermissionNames(...others), body)
      expect(everythingElse.status).toBe(403)
    })

    it('rejects a user whose permissions belong to another resource', async () => {
      await authenticated(app, testAuthTokens.wrongPlatform).get(configsUrl('1')).expect(403)
      const lookalike = tokenWithPermissionNames('TASKSVC_NOTIFICATION_LOG_READ', 'TASKSVC_TASK_READ')
      await authenticated(app, lookalike).get(configsUrl('1')).expect(403)
    })

    it('lets a read-only user read but not change anything', async () => {
      const { task } = await seedBase()
      const config = await createConfig(task, { leadTime: '00:00:00', sendTime: '08:00:00', isActive: true })
      const readOnly = tokenWithPermissionNames(PERMISSIONS.READ)

      await authenticated(app, readOnly).get(configsUrl(task)).expect(200)
      await authenticated(app, readOnly)
        .post(configsUrl(task))
        .send({ leadTime: '2 days', sendTime: '08:00:00', isActive: true })
        .expect(403)
      await authenticated(app, readOnly).patch(configUrl(task, config.id)).send({ isActive: false }).expect(403)
      await authenticated(app, readOnly).delete(configUrl(task, config.id)).expect(403)

      const configs = await listConfigs(task)
      expect(configs).toHaveLength(1)
      expect(configs[0]).toMatchObject({ id: config.id, leadTime: '00:00:00', isActive: true })
    })
  })
})
