import type { Express } from 'express'
import request from 'supertest'
import { PAGE_DEFAULT_LIMIT, permissions } from 'task-service-common'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { ACTOR_ID, BAD_IDS, MISSING_ID } from './support/constants'
import {
  closeTestDatabase,
  initializeTestDatabase,
  queryTestDatabase,
  readAuditRows,
  resetTestDatabase,
} from './support/database'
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

// Creating a task generates up to 91 instances with triggers, so give the heavier tests room.
vi.setConfig({ testTimeout: 30_000 })

// Names the task DTO uses for its nested collections. Change them here if the mapper differs.
const FIELD = {
  taskInstances: 'taskInstances',
  taskItems: 'taskItems',
  notificationConfigs: 'notificationConfigs',
  history: 'history',
} as const

const PERMISSIONS = {
  CREATE: permissions.tasks.create,
  READ: permissions.tasks.read,
  UPDATE: permissions.tasks.update,
  DELETE: permissions.tasks.delete,
} as const
const OPTIONAL = {
  INSTANCES: permissions.taskInstances.read,
  ITEMS: permissions.taskItems.read,
  CONFIGS: permissions.notificationConfigs.read,
  AUDIT: permissions.tasks.audit,
} as const
type Action = keyof typeof PERMISSIONS

type Json = Record<string, unknown>
type Query = Record<string, string | number>
type Created = { id: string } & Json

const tasksUrl = '/api/v1/tasks'
const taskUrl = (id: string) => `${tasksUrl}/${id}`

// ---- dates ----
// Instance generation looks 90 days ahead of the real clock, so tests build their dates from it.
// Starting 1.5 days out keeps every expected count away from a boundary by at least 12 hours.
const DAY = 86_400_000
const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z')
const inDays = (days: number) => iso(Date.now() + days * DAY)
const plusDays = (isoDate: string, days: number) => iso(Date.parse(isoDate) + days * DAY)

describe('tasks HTTP integration', () => {
  let app: Express
  let allToken: string
  let readerToken: string
  let fullToken: string

  beforeAll(async () => {
    stubAuthService()
    allToken = tokenWithPermissionNames(...Object.values(PERMISSIONS))
    readerToken = tokenWithPermissionNames(PERMISSIONS.READ)
    fullToken = tokenWithPermissionNames(PERMISSIONS.READ, ...Object.values(OPTIONAL))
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
  const readTasks = (query: Query = {}) => api().get(tasksUrl).query(query)
  const readTasksWithTaskAreas = (query: Query, areas: string[]) => {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(query)) params.set(key, String(value))
    for (const area of areas) params.append('taskArea', area)
    return api().get(`${tasksUrl}?${params.toString()}`)
  }
  const readTask = (id: string, query: Query = {}) => api().get(taskUrl(id)).query(query)
  const readTaskAreas = () => api().get(`${tasksUrl}/task-areas`)

  const only = <T>(list: T[], index: number): T => {
    const value = list[index]
    if (value === undefined) throw new Error(`No element at index ${index}`)
    return value
  }
  const asSet = (list: string[]) => [...list].sort()
  const namesOf = (res: { body: { data: { title: string }[] } }) => res.body.data.map((t) => t.title)

  const taskBody = (assignedTo: string, overrides: Json = {}): Json => ({
    title: 'CLEAN WINDOWS',
    description: 'ALL OF THEM',
    recurrence: 0,
    priority: 'medium',
    effort: 'medium',
    taskArea: [],
    assignedTo,
    startDate: inDays(1.5),
    isActive: true,
    items: [],
    notificationConfigs: [],
    ...overrides,
  })

  async function createTask(body: Json): Promise<Created> {
    const res = await api().post(tasksUrl).send(body).expect(200)
    return res.body.data[0] as Created
  }

  // ---- direct database reads, so assertions don't depend on the API under test ----

  async function count(sql: string, params: unknown[] = []): Promise<number> {
    const [row] = await queryTestDatabase<{ n: number | string | bigint }>(sql, params)
    return Number(row?.n ?? 0)
  }
  const countFor = (table: string, taskId: string) =>
    count(`SELECT count(*)::int AS n FROM ${table} WHERE task_id = $1`, [taskId])
  const countAll = (table: string) => count(`SELECT count(*)::int AS n FROM ${table}`)

  async function instancesOf(taskId: string) {
    const rows = await queryTestDatabase<{
      id: string | number | bigint
      due_date: Date | string
      status: string
      assigned_to: string | number | bigint
      original_assigned_to: string | number | bigint
    }>(
      'SELECT id, due_date, status, assigned_to, original_assigned_to FROM task_instances WHERE task_id = $1 ORDER BY due_date, id',
      [taskId],
    )
    return rows.map((r) => ({
      id: String(r.id),
      dueDate: new Date(r.due_date),
      status: r.status,
      assignedTo: String(r.assigned_to),
      originalAssignedTo: String(r.original_assigned_to),
    }))
  }
  const instanceIds = async (taskId: string) => (await instancesOf(taskId)).map((i) => i.id)

  async function auditCount(table: string, action: string) {
    return count(
      'SELECT count(*)::int AS n FROM audit_logs WHERE table_name = $1 AND action = $2 AND changed_by = $3',
      [table, action, Number(ACTOR_ID)],
    )
  }

  // ---- changing instance state behind the API's back ----

  const tickItems = (instanceId: string, memberId: string) =>
    queryTestDatabase(
      `UPDATE task_instance_items SET is_completed = true, completed_by = $2, completed_at = now()
       WHERE task_instance_id = $1`,
      [instanceId, memberId],
    )
  async function completeInstance(instanceId: string, memberId: string) {
    await tickItems(instanceId, memberId)
    await queryTestDatabase(
      `UPDATE task_instances SET status = 'completed', completed_by = $2, completed_at = now() WHERE id = $1`,
      [instanceId, memberId],
    )
  }

  async function createWeekly(assignedTo: string, overrides: Json = {}, expectedInstances = 1) {
    const task = await createTask(taskBody(assignedTo, { recurrence: 7, ...overrides }))
    const ids = await instanceIds(task.id)
    expect(ids).toHaveLength(expectedInstances)
    return { task, ids }
  }
  const oneItem = [{ title: 'A', description: '' }]

  // =========================================================================================

  describe('create', () => {
    it('creates the whole aggregate: task, checklist, notification configs and the first instances', async () => {
      const caller = await seedMember(1)
      const startDate = inDays(1.5)
      const endDate = plusDays(startDate, 40)

      const res = await api()
        .post(tasksUrl)
        .send({
          title: '  CLEAN WINDOWS  ',
          description: '  ALL OF THEM  ',
          recurrence: 7,
          priority: 'high',
          effort: 'large',
          taskArea: ['  KITCHEN ', 'BATHROOM'],
          assignedTo: caller,
          startDate,
          endDate,
          isActive: true,
          items: [
            { title: ' LIVING ROOM ', description: ' ALL FOUR ' },
            { title: 'KITCHEN', description: '' },
          ],
          notificationConfigs: [
            { leadTime: '1 day', sendTime: '09:30' },
            { leadTime: '00:00:00', sendTime: '08:00:00' },
          ],
        })
        .expect(200)

      expect(res.body.data).toHaveLength(1)
      const created = res.body.data[0]
      expect(created).toMatchObject({
        id: expect.any(String),
        title: 'CLEAN WINDOWS',
        description: 'ALL OF THEM',
        recurrence: 7,
        priority: 'high',
        effort: 'large',
        taskArea: ['KITCHEN', 'BATHROOM'],
        assignedTo: caller,
        startDate: new Date(startDate).toISOString(),
        endDate: new Date(endDate).toISOString(),
        isActive: true,
      })
      expect(created[FIELD.taskItems]).toHaveLength(2)
      expect(created[FIELD.notificationConfigs]).toHaveLength(2)
      expect(created[FIELD.taskInstances]).toHaveLength(1) // weekly from +1.5 days up to +40 days: 1.5, 8.5, ... 36.5

      // the checklist: trimmed, numbered in array order
      expect(
        await queryTestDatabase(
          'SELECT title, description, position, is_active FROM task_items WHERE task_id = $1 ORDER BY position',
          [created.id],
        ),
      ).toEqual([
        { title: 'LIVING ROOM', description: 'ALL FOUR', position: 1, is_active: true },
        { title: 'KITCHEN', description: '', position: 2, is_active: true },
      ])

      // the reminders: send time stored as HH:MM:SS
      expect(
        await queryTestDatabase(
          'SELECT lead_time::text AS lead_time, send_time::text AS send_time, is_active FROM notification_configs WHERE task_id = $1 ORDER BY lead_time',
          [created.id],
        ),
      ).toEqual([
        { lead_time: '00:00:00', send_time: '08:00:00', is_active: true },
        { lead_time: '1 day', send_time: '09:30:00', is_active: true },
      ])

      // six instances, each with a copy of both checklist items
      const instances = await instancesOf(created.id)
      expect(instances).toHaveLength(1)
      expect(instances[0]?.dueDate.toISOString()).toBe(new Date(startDate).toISOString())
      expect(instances.every((i) => i.status === 'pending' && i.assignedTo === caller)).toBe(true)
      expect(await countFor('task_instance_items', created.id)).toBe(2)

      expect(res.body.metadata.responseCrudInfo.insertedRowsCount).toBe(8)
    })

    it('applies the defaults: once, medium, medium, active, one reminder at due time', async () => {
      const caller = await seedMember(1)
      const startDate = inDays(1.5)

      const res = await api()
        .post(tasksUrl)
        .send({
          title: 'MINIMAL',
          assignedTo: caller,
          description: '',
          recurrence: 0,
          priority: 'medium',
          effort: 'medium',
          startDate,
          isActive: true,
        })
        .expect(200)

      expect(res.body.data[0]).toMatchObject({
        title: 'MINIMAL',
        description: '',
        recurrence: 0,
        priority: 'medium',
        effort: 'medium',
        taskArea: [],
        endDate: '',
        isActive: true,
      })
      const id = res.body.data[0].id
      expect(
        await queryTestDatabase(
          'SELECT lead_time::text AS lead_time, send_time::text AS send_time FROM notification_configs WHERE task_id = $1',
          [id],
        ),
      ).toEqual([{ lead_time: '00:00:00', send_time: '08:00:00' }])
      expect(await instanceIds(id)).toHaveLength(1)
    })

    it('creates no reminders when notificationConfigs is an empty list', async () => {
      const caller = await seedMember(1)

      const task = await createTask(taskBody(caller))
      expect(await countFor('notification_configs', task.id)).toBe(0)
    })

    it('accepts every lead time', async () => {
      const caller = await seedMember(1)
      const leadTimes = ['00:00:00', '00:15:00', '01:00:00', '02:00:00', '1 day', '2 days', '7 days']

      const task = await createTask(
        taskBody(caller, { notificationConfigs: leadTimes.map((leadTime) => ({ leadTime, sendTime: '08:00' })) }),
      )

      const rows = await queryTestDatabase<{ lead_time: string }>(
        'SELECT lead_time::text AS lead_time FROM notification_configs WHERE task_id = $1 ORDER BY lead_time',
        [task.id],
      )
      expect(rows.map((r) => r.lead_time)).toEqual(leadTimes)
    })

    it('accepts the first and the last second of the day as a send time', async () => {
      const caller = await seedMember(1)

      const task = await createTask(
        taskBody(caller, {
          notificationConfigs: [
            { leadTime: '1 day', sendTime: '00:00' },
            { leadTime: '2 days', sendTime: '23:59:59' },
          ],
        }),
      )

      const rows = await queryTestDatabase<{ send_time: string }>(
        'SELECT send_time::text AS send_time FROM notification_configs WHERE task_id = $1 ORDER BY lead_time',
        [task.id],
      )
      expect(rows.map((r) => r.send_time)).toEqual(['00:00:00', '23:59:59'])
    })

    it('allows two tasks with the same title', async () => {
      const caller = await seedMember(1)

      await createTask(taskBody(caller))
      await createTask(taskBody(caller))
      expect(await countAll('tasks')).toBe(2)
    })

    describe('which instances are generated', () => {
      it('gives a one-off task in the past its single instance', async () => {
        const caller = await seedMember(1)

        const task = await createTask(taskBody(caller, { recurrence: 0, startDate: '2026-01-15T09:00:00Z' }))
        expect(await instanceIds(task.id)).toHaveLength(1)
      })

      it('stops at the end date, inclusive', async () => {
        const caller = await seedMember(1)
        const startDate = inDays(1.5)

        const task = await createTask(
          taskBody(caller, { recurrence: 1, startDate, endDate: plusDays(startDate, 5.04) }),
        )

        const instances = await instancesOf(task.id)
        expect(instances).toHaveLength(1) // +0 .. +5 days
        expect(instances.every((i) => i.dueDate.getTime() <= Date.parse(plusDays(startDate, 5.04)))).toBe(true)
      })

      it('creates no instances for an inactive task, but still creates its checklist and reminders', async () => {
        const caller = await seedMember(1)

        const task = await createTask(
          taskBody(caller, {
            recurrence: 7,
            isActive: false,
            items: oneItem,
            notificationConfigs: [{ leadTime: '1 day', sendTime: '08:00' }],
          }),
        )

        expect(task.isActive).toBe(false)
        expect(await countFor('task_instances', task.id)).toBe(0)
        expect(await countFor('task_items', task.id)).toBe(1)
        expect(await countFor('notification_configs', task.id)).toBe(1)
      })

      it('copies the whole checklist onto every instance', async () => {
        const caller = await seedMember(1)
        const items = ['A', 'B', 'C'].map((title) => ({ title, description: '' }))

        const task = await createTask(taskBody(caller, { recurrence: 7, items }))

        expect(await countFor('task_instance_items', task.id)).toBe(3)
        const perInstance = await queryTestDatabase<{ n: number }>(
          'SELECT count(*)::int AS n FROM task_instance_items WHERE task_id = $1 GROUP BY task_instance_id',
          [task.id],
        )
        expect(perInstance).toHaveLength(1)
        expect(perInstance.every((r) => r.n === 3)).toBe(true)
        const titles = await queryTestDatabase<{ title: string }>(
          'SELECT title FROM task_instance_items WHERE task_instance_id = $1 ORDER BY position',
          [only(await instanceIds(task.id), 0)],
        )
        expect(titles.map((t) => t.title)).toEqual(['A', 'B', 'C'])
      })
    })

    describe('the assignee', () => {
      it('assigns the task and its instances to the member given', async () => {
        const caller = await seedMember(1)
        const other = await seedMember(2)

        const task = await createTask(taskBody(other, { recurrence: 7 }))

        expect(task.assignedTo).toBe(other)
        const instances = await instancesOf(task.id)
        expect(instances.every((i) => i.assignedTo === other && i.originalAssignedTo === other)).toBe(true)
        expect(caller).not.toBe(other)
      })

      it('returns 400 and writes nothing when the assignee does not exist', async () => {
        await seedMember(1)

        const res = await api().post(tasksUrl).send(taskBody(MISSING_ID)).expect(400)

        expect(res.body.metadata.responseStatusInfo.errMsg).toContain('Assignee not found')
        expect(await countAll('tasks')).toBe(0)
      })
    })

    it('attributes every created row to the caller', async () => {
      const caller = await seedMember(1)

      const task = await createTask(
        taskBody(caller, {
          recurrence: 7,
          items: oneItem,
          notificationConfigs: [{ leadTime: '1 day', sendTime: '08:00' }],
        }),
      )

      expect(await readAuditRows('tasks', task.id)).toEqual([{ action: 'INSERT', changedBy: ACTOR_ID }])
      expect(await auditCount('task_items', 'INSERT')).toBe(1)
      expect(await auditCount('notification_configs', 'INSERT')).toBe(1)
      expect(await auditCount('task_instances', 'INSERT')).toBe(1)
      expect(await auditCount('task_instance_items', 'INSERT')).toBe(1)
    })

    it('ignores id and audit fields sent by the client', async () => {
      const caller = await seedMember(1)

      const res = await api()
        .post(tasksUrl)
        .send({ ...taskBody(caller), id: '77', createdBy: 999, updatedBy: 999 })
        .expect(400)

      expect(res.body.data).toEqual([])
      expect(res.body.metadata.responseStatusInfo.errMsg).toContain('Unrecognized keys: "id", "createdBy", "updatedBy"')
    })

    it('rolls everything back when instance generation fails', async () => {
      const caller = await seedMember(1)
      // A member with a timezone the database would never accept, so only a disabled trigger can create one
      await queryTestDatabase('ALTER TABLE members DISABLE TRIGGER members_validate_timezone')
      try {
        await queryTestDatabase(`UPDATE members SET timezone = 'Nope/Zone' WHERE id = $1`, [caller])
      } finally {
        await queryTestDatabase('ALTER TABLE members ENABLE TRIGGER members_validate_timezone')
      }

      const res = await api()
        .post(tasksUrl)
        .send(
          taskBody(caller, {
            recurrence: 7,
            items: oneItem,
            notificationConfigs: [{ leadTime: '1 day', sendTime: '08:00' }],
          }),
        )
      expect(res.status).toBe(500)

      for (const table of ['tasks', 'task_items', 'notification_configs', 'task_instances', 'task_instance_items']) {
        expect(await countAll(table)).toBe(0)
      }
      expect(
        await count(
          `SELECT count(*)::int AS n FROM audit_logs WHERE table_name IN ('tasks', 'task_items', 'notification_configs', 'task_instances', 'task_instance_items')`,
        ),
      ).toBe(0)
    })

    describe('validation', () => {
      const valid = () => ({ title: 'CLEAN WINDOWS', assignedTo: '1', startDate: inDays(1.5) })
      const manyItems = Array.from({ length: 101 }, (_, i) => ({ title: `Item ${i}`, description: '' }))
      const manyConfigs = ['00:00:00', '00:15:00', '01:00:00', '02:00:00', '1 day', '2 days', '7 days']
        .flatMap((leadTime) => [`08:00`, `09:00`].map((sendTime) => ({ leadTime, sendTime })))
        .slice(0, 11)

      it.each<[string, () => Json]>([
        ['an empty body', () => ({})],
        ['a missing title', () => ({ assignedTo: '1', startDate: inDays(1.5) })],
        ['an empty title', () => ({ ...valid(), title: '' })],
        ['a whitespace title', () => ({ ...valid(), title: '   ' })],
        ['a numeric title', () => ({ ...valid(), title: 5 })],
        ['a missing assignee', () => ({ title: 'x', startDate: inDays(1.5) })],
        ['a malformed assignee', () => ({ ...valid(), assignedTo: 'abc' })],
        ['a zero assignee', () => ({ ...valid(), assignedTo: '0' })],
        ['a numeric assignee', () => ({ ...valid(), assignedTo: 1 })],
        ['a missing start date', () => ({ title: 'x', assignedTo: '1' })],
        ['a start date without a time', () => ({ ...valid(), startDate: '2026-03-10' })],
        ['a start date that is not a date', () => ({ ...valid(), startDate: 'tomorrow' })],
        ['an end date that is not a date', () => ({ ...valid(), endDate: 'later' })],
        [
          'an end date before the start date',
          () => ({ ...valid(), startDate: '2026-06-01T09:00:00Z', endDate: '2026-05-01T09:00:00Z' }),
        ],
        [
          'an end date equal to the start date',
          () => ({ ...valid(), startDate: '2026-06-01T09:00:00Z', endDate: '2026-06-01T09:00:00Z' }),
        ],
        ['an unknown recurrence', () => ({ ...valid(), recurrence: -1 })],
        ['a recurrence in the wrong case', () => ({ ...valid(), recurrence: 366 })],
        ['a recurrence that is not a whole number', () => ({ ...valid(), recurrence: 1.5 })],
        ['an unknown priority', () => ({ ...valid(), priority: 'critical' })],
        ['an unknown effort', () => ({ ...valid(), effort: 'huge' })],
        ['a task area that is not a list', () => ({ ...valid(), taskArea: 'kitchen' })],
        ['an empty task area entry', () => ({ ...valid(), taskArea: [''] })],
        ['a non-boolean isActive', () => ({ ...valid(), isActive: 'yes' })],
        ['items that are not a list', () => ({ ...valid(), items: 'A' })],
        ['an item without a title', () => ({ ...valid(), items: [{ description: 'x' }] })],
        ['an item with an empty title', () => ({ ...valid(), items: [{ title: '', description: '' }] })],
        ['more than 100 items', () => ({ ...valid(), items: manyItems })],
        [
          'an unknown lead time',
          () => ({ ...valid(), notificationConfigs: [{ leadTime: '3 days', sendTime: '08:00' }] }),
        ],
        [
          'a lead time that is a readable key',
          () => ({ ...valid(), notificationConfigs: [{ leadTime: '2_hours', sendTime: '08:00' }] }),
        ],
        ['an hour above 23', () => ({ ...valid(), notificationConfigs: [{ leadTime: '1 day', sendTime: '25:00' }] })],
        [
          'a send time with text',
          () => ({ ...valid(), notificationConfigs: [{ leadTime: '1 day', sendTime: '8am' }] }),
        ],
        [
          'the same reminder twice',
          () => ({
            ...valid(),
            notificationConfigs: [
              { leadTime: '1 day', sendTime: '08:00:00' },
              { leadTime: '1 day', sendTime: '08:00:00' },
            ],
          }),
        ],
        [
          'the same reminder twice, written as 08:00 and 08:00:00',
          () => ({
            ...valid(),
            notificationConfigs: [
              { leadTime: '1 day', sendTime: '08:00' },
              { leadTime: '1 day', sendTime: '08:00:00' },
            ],
          }),
        ],
        ['more than 10 reminders', () => ({ ...valid(), notificationConfigs: manyConfigs })],
      ])('rejects %s with 400, and writes nothing', async (_label, body) => {
        await seedMember(1)

        const res = await api().post(tasksUrl).send(body()).expect(400)
        expect(res.body.data).toEqual([])
        expect(await countAll('tasks')).toBe(0)
      })

      it('rejects a malformed JSON body with 400', async () => {
        await api().post(tasksUrl).set('Content-Type', 'application/json').send('{"title": ').expect(400)
      })
    })
  })

  describe('list', () => {
    async function seedFilterTasks() {
      const firstMember = await seedMember(1)
      const secondMember = await seedMember(2)
      const entries = [
        { title: 'ALPHA KITCHEN', assignedTo: firstMember, areas: ['KITCHEN'], recurrence: 0, isActive: true },
        { title: 'ALPHA GARDEN', assignedTo: secondMember, areas: ['GARDEN'], recurrence: 7, isActive: false },
        {
          title: 'BETA GARDEN',
          assignedTo: firstMember,
          areas: ['GARDEN', 'OFFICE'],
          recurrence: 3,
          isActive: true,
        },
        { title: 'GAMMA EMPTY', assignedTo: secondMember, areas: [], recurrence: 0, isActive: false },
      ]

      for (const entry of entries) {
        const id = await seedTask(entry.assignedTo, entry.title, entry.areas)
        await queryTestDatabase('UPDATE tasks SET recurrence = $2, is_active = $3 WHERE id = $1', [
          id,
          entry.recurrence,
          entry.isActive,
        ])
      }

      return firstMember
    }

    it('returns an empty page with zero totals when there are no tasks', async () => {
      const res = await readTasks().expect(200)
      expect(res.body.data).toEqual([])
      expect(res.body.metadata.responsePageInfo).toMatchObject({ totalItems: 0, totalPages: 0 })
    })

    it('returns the tasks ordered by title, with default pagination', async () => {
      const caller = await seedMember(1)
      for (const title of ['CHARLIE', 'ALPHA', 'BRAVO']) await seedTask(caller, title)

      const res = await readTasks().expect(200)
      expect(namesOf(res)).toEqual(['ALPHA', 'BRAVO', 'CHARLIE'])
      expect(res.body.metadata.responsePageInfo).toMatchObject({
        totalItems: 3,
        totalPages: 1,
        pageNumber: 1,
        perPage: 50,
      })
    })

    it('breaks ties on identical titles by id', async () => {
      const caller = await seedMember(1)
      const first = await seedTask(caller, 'Same')
      const second = await seedTask(caller, 'Same')

      const res = await readTasks().expect(200)
      expect(res.body.data.map((t: { id: string }) => t.id)).toEqual([first, second])
    })

    it('maps a task', async () => {
      const caller = await seedMember(1)
      const task = await createTask(
        taskBody(caller, { title: 'MAPPED', priority: 'urgent', effort: 'small', taskArea: ['GARDEN'] }),
      )

      const res = await readTasks().expect(200)
      expect(res.body.data[0]).toMatchObject({
        id: task.id,
        title: 'MAPPED',
        recurrence: 0,
        priority: 'urgent',
        effort: 'small',
        taskArea: ['GARDEN'],
        assignedTo: caller,
        isActive: true,
      })
    })

    it('pages through the tasks in order', async () => {
      const caller = await seedMember(1)
      for (const title of ['ALPHA', 'BRAVO', 'CHARLIE']) await seedTask(caller, title)

      const page2 = await readTasks({ page: 2, limit: 1 }).expect(200)
      expect(namesOf(page2)).toEqual(['BRAVO'])
      expect(page2.body.metadata.responsePageInfo).toMatchObject({
        totalItems: 3,
        totalPages: 3,
        pageNumber: 2,
        perPage: 1,
      })
    })

    it('returns an empty page, not an error, past the last page', async () => {
      const caller = await seedMember(1)
      await seedTask(caller, 'ALPHA')

      const res = await readTasks({ page: 5, limit: 1 }).expect(200)
      expect(res.body.data).toEqual([])
      expect(res.body.metadata.responsePageInfo).toMatchObject({ totalItems: 1, totalPages: 1, pageNumber: 5 })
    })

    describe('filters', () => {
      it('filters by assignee and supports the all assignees option', async () => {
        const firstMember = await seedFilterTasks()

        const filtered = await readTasks({ assignedTo: firstMember }).expect(200)
        expect(namesOf(filtered)).toEqual(['ALPHA KITCHEN', 'BETA GARDEN'])

        const all = await readTasks({ assignedTo: 'all' }).expect(200)
        expect(namesOf(all)).toEqual(['ALPHA GARDEN', 'ALPHA KITCHEN', 'BETA GARDEN', 'GAMMA EMPTY'])
      })

      it.each([
        ['active', ['ALPHA KITCHEN', 'BETA GARDEN']],
        ['inactive', ['ALPHA GARDEN', 'GAMMA EMPTY']],
        ['all', ['ALPHA GARDEN', 'ALPHA KITCHEN', 'BETA GARDEN', 'GAMMA EMPTY']],
      ] as const)('filters by active state: %s', async (active, expected) => {
        await seedFilterTasks()

        const res = await readTasks({ active }).expect(200)
        expect(namesOf(res)).toEqual(expected)
      })

      it.each([
        ['once', ['ALPHA KITCHEN', 'GAMMA EMPTY']],
        ['recurring', ['ALPHA GARDEN', 'BETA GARDEN']],
        ['all', ['ALPHA GARDEN', 'ALPHA KITCHEN', 'BETA GARDEN', 'GAMMA EMPTY']],
      ] as const)('filters by recurrence: %s', async (recurrence, expected) => {
        await seedFilterTasks()

        const res = await readTasks({ recurrence }).expect(200)
        expect(namesOf(res)).toEqual(expected)
      })

      it('matches title patterns with SQL LIKE semantics', async () => {
        await seedFilterTasks()

        const res = await readTasks({ title: 'ALPHA' }).expect(200)
        expect(namesOf(res)).toEqual(['ALPHA GARDEN', 'ALPHA KITCHEN'])
        expect(res.body.metadata.responsePageInfo).toMatchObject({ totalItems: 2, totalPages: 1 })
      })

      it('matches tasks overlapping any requested task area', async () => {
        await seedFilterTasks()

        const singleArea = await readTasksWithTaskAreas({}, ['GARDEN']).expect(200)
        expect(namesOf(singleArea)).toEqual(['ALPHA GARDEN', 'BETA GARDEN'])

        const res = await readTasksWithTaskAreas({}, ['KITCHEN', 'GARDEN']).expect(200)
        expect(namesOf(res)).toEqual(['ALPHA GARDEN', 'ALPHA KITCHEN', 'BETA GARDEN'])

        const noMatch = await readTasksWithTaskAreas({}, ['GARAGE']).expect(200)
        expect(noMatch.body.data).toEqual([])
        expect(noMatch.body.metadata.responsePageInfo).toMatchObject({ totalItems: 0, totalPages: 0 })
      })

      it('combines all filters and reports pagination totals for the filtered result', async () => {
        const firstMember = await seedFilterTasks()

        const res = await readTasksWithTaskAreas(
          {
            assignedTo: firstMember,
            active: 'active',
            recurrence: 'recurring',
            title: 'GARDEN',
          },
          ['GARDEN', 'OFFICE'],
        ).expect(200)

        expect(namesOf(res)).toEqual(['BETA GARDEN'])
        expect(res.body.metadata.responsePageInfo).toMatchObject({ totalItems: 1, totalPages: 1 })
      })
    })

    it.each<[string, Query]>([
      ['page 0', { page: 0 }],
      ['a negative page', { page: -1 }],
      ['a fractional page', { page: '1.5' }],
      ['limit 0', { limit: 0 }],
      ['a limit above the maximum', { limit: 1001 }],
      ['a non-numeric limit', { limit: 'xy' }],
    ])('rejects %s with 400', async (_label, query) => {
      await readTasks(query).expect(400)
    })
  })

  describe('read', () => {
    async function seedFullTask() {
      const caller = await seedMember(1)
      const task = await createTask(
        taskBody(caller, {
          recurrence: 7,
          items: [
            { title: 'LIVING ROOM', description: '' },
            { title: 'KITCHEN', description: '' },
          ],
          notificationConfigs: [{ leadTime: '1 day', sendTime: '08:00' }],
        }),
      )
      return { caller, task }
    }

    const readAs = (token: string, id: string, query: Query = {}) =>
      authenticated(app, token).get(taskUrl(id)).query(query)
    const nested = (res: { body: { data: Json[] } }, field: string) => (res.body.data[0]?.[field] ?? []) as Json[]
    const bodyText = (res: { body: unknown }) => JSON.stringify(res.body)
    const ALL_FLAGS: Query = {
      includeInstances: 'true',
      includeItems: 'true',
      includeConfigs: 'true',
      includeHistory: 'true',
    }

    // What must never show up without the permission: the nested field itself, and a value that only that part holds
    const PARTS = [
      {
        part: 'instances',
        flag: 'includeInstances',
        permission: OPTIONAL.INSTANCES,
        field: FIELD.taskInstances,
        count: 1,
        leak: /"status":"pending"/,
      },
      {
        part: 'checklist',
        flag: 'includeItems',
        permission: OPTIONAL.ITEMS,
        field: FIELD.taskItems,
        count: 2,
        leak: /LIVING ROOM/,
      },
      {
        part: 'reminders',
        flag: 'includeConfigs',
        permission: OPTIONAL.CONFIGS,
        field: FIELD.notificationConfigs,
        count: 1,
        leak: /"1 day"/,
      },
      {
        part: 'history',
        flag: 'includeHistory',
        permission: OPTIONAL.AUDIT,
        field: FIELD.history,
        count: 1,
        leak: /"(INSERT|UPDATE)"/,
      },
    ] as const

    it('returns a task without its nested data by default', async () => {
      const { caller, task } = await seedFullTask()

      const res = await readTask(task.id).expect(200)
      expect(res.body.data).toHaveLength(1)
      expect(res.body.data[0]).toMatchObject({ id: task.id, title: 'CLEAN WINDOWS', assignedTo: caller })
      for (const field of Object.values(FIELD)) expect(nested(res, field)).toEqual([])
    })

    describe.each(PARTS)('the $part ($flag)', ({ flag, permission, field, count, leak }) => {
      it('is included for a caller with the permission', async () => {
        const { task } = await seedFullTask()
        const token = tokenWithPermissionNames(PERMISSIONS.READ, permission)

        const res = await readAs(token, task.id, { [flag]: 'true' }).expect(200)
        expect(nested(res, field)).toHaveLength(count)
        for (const other of PARTS.filter((p) => p.field !== field)) expect(nested(res, other.field)).toEqual([])
      })

      it('is left out for a caller without it, who still gets the task', async () => {
        const { caller, task } = await seedFullTask()

        // 200 and an empty part, not 403: asking for more than you may see is not an error
        const res = await readAs(readerToken, task.id, { [flag]: 'true' }).expect(200)

        expect(res.body.data[0]).toMatchObject({ id: task.id, title: 'CLEAN WINDOWS', assignedTo: caller })
        expect(nested(res, field)).toEqual([])
        expect(bodyText(res)).not.toMatch(leak)
      })

      it('is not unlocked by the other optional permissions', async () => {
        const { task } = await seedFullTask()
        const others = Object.values(OPTIONAL).filter((p) => p !== permission)
        const token = tokenWithPermissionNames(PERMISSIONS.READ, ...others)

        const res = await readAs(token, task.id, { [flag]: 'true' }).expect(200)
        expect(nested(res, field)).toEqual([])
        expect(bodyText(res)).not.toMatch(leak)
      })

      it('is left out when it is switched off, even for a caller who may see it', async () => {
        const { task } = await seedFullTask()
        const token = tokenWithPermissionNames(PERMISSIONS.READ, permission)

        const res = await readAs(token, task.id, { [flag]: 'false' }).expect(200)
        expect(nested(res, field)).toEqual([])
      })

      it('does not unlock the task itself: the optional permission alone is not enough', async () => {
        const { task } = await seedFullTask()
        const token = tokenWithPermissionNames(permission)

        await readAs(token, task.id, { [flag]: 'true' }).expect(403)
      })
    })

    describe('what each part contains', () => {
      it('lists the instances of the task', async () => {
        const { task } = await seedFullTask()

        const res = await readAs(fullToken, task.id, { includeInstances: 'true' }).expect(200)
        expect(nested(res, FIELD.taskInstances)).toHaveLength(1)
        expect(nested(res, FIELD.taskInstances).every((i) => i.taskId === task.id)).toBe(true)
      })

      it('lists pending, completed and skipped instances together, the latest due date first', async () => {
        const member = await seedMember()
        const task = await seedTask(member)
        const pending = await seedInstance(task, member, '2026-03-10T09:00:00Z')
        const skipped = await seedInstance(task, member, '2026-03-11T09:00:00Z')
        const completed = await seedInstance(task, member, '2026-03-12T09:00:00Z')
        const lastPending = await seedInstance(task, member, '2026-03-13T09:00:00Z')
        await queryTestDatabase(`UPDATE task_instances SET status = 'skipped' WHERE id = $1`, [skipped])
        await queryTestDatabase(
          `UPDATE task_instances SET status = 'completed', completed_by = $2, completed_at = now() WHERE id = $1`,
          [completed, member],
        )

        const res = await readAs(fullToken, task, { includeInstances: 'true' }).expect(200)
        expect(nested(res, FIELD.taskInstances).map((i) => i.id)).toEqual([lastPending, completed, skipped, pending])
      })

      it('keeps the pending instances due soonest, and the completed ones, when there are very many', async () => {
        const member = await seedMember()
        const task = await seedTask(member)
        const completed = await seedInstance(task, member, '2026-03-01T09:00:00Z')
        await queryTestDatabase(
          `UPDATE task_instances SET status = 'completed', completed_by = $2, completed_at = now() WHERE id = $1`,
          [completed, member],
        )
        const pending: string[] = []
        for (let day = 0; day < PAGE_DEFAULT_LIMIT + 5; day++) {
          pending.push(await seedInstance(task, member, new Date(Date.UTC(2026, 2, 2 + day, 9)).toISOString()))
        }

        const res = await readAs(fullToken, task, { includeInstances: 'true' }).expect(200)
        expect(nested(res, FIELD.taskInstances).map((i) => i.id)).toEqual([
          ...pending.slice(0, PAGE_DEFAULT_LIMIT).reverse(),
          completed,
        ])
      })

      it('lists the checklist in order', async () => {
        const { task } = await seedFullTask()

        const res = await readAs(fullToken, task.id, { includeItems: 'true' }).expect(200)
        expect(nested(res, FIELD.taskItems).map((i) => i.title)).toEqual(['LIVING ROOM', 'KITCHEN'])
      })

      it('lists the reminders', async () => {
        const { task } = await seedFullTask()

        const res = await readAs(fullToken, task.id, { includeConfigs: 'true' }).expect(200)
        expect(nested(res, FIELD.notificationConfigs)).toHaveLength(1)
        expect(nested(res, FIELD.notificationConfigs)[0]).toMatchObject({ leadTime: '1 day', sendTime: '08:00:00' })
      })

      it('lists the history, newest first', async () => {
        const { task } = await seedFullTask()
        await api().patch(taskUrl(task.id)).send({ title: 'RENAMED' }).expect(200)

        const res = await readAs(fullToken, task.id, { includeHistory: 'true' }).expect(200)
        expect(nested(res, FIELD.history).map((h) => h.action)).toEqual(['INSERT'])
        expect(nested(res, FIELD.history)[0]).toMatchObject({ changedBy: ACTOR_ID })
      })
    })

    describe('several parts together', () => {
      it('includes all four for a caller who may see all four', async () => {
        const { task } = await seedFullTask()

        const res = await readAs(fullToken, task.id, ALL_FLAGS).expect(200)

        expect(nested(res, FIELD.taskInstances)).toHaveLength(1)
        expect(nested(res, FIELD.taskItems)).toHaveLength(2)
        expect(nested(res, FIELD.notificationConfigs)).toHaveLength(1)
        expect(nested(res, FIELD.history)).toHaveLength(1)
      })

      it('decides each part separately', async () => {
        const { task } = await seedFullTask()
        const token = tokenWithPermissionNames(PERMISSIONS.READ, OPTIONAL.INSTANCES, OPTIONAL.AUDIT)

        const res = await readAs(token, task.id, ALL_FLAGS).expect(200)

        expect(nested(res, FIELD.taskInstances)).toHaveLength(1)
        expect(nested(res, FIELD.history)).toHaveLength(1)
        expect(nested(res, FIELD.taskItems)).toEqual([])
        expect(nested(res, FIELD.notificationConfigs)).toEqual([])
      })

      it('answers a caller with none of the optional permissions exactly as if nothing had been asked for', async () => {
        const { task } = await seedFullTask()

        const asked = await readAs(readerToken, task.id, ALL_FLAGS).expect(200)
        const notAsked = await readAs(readerToken, task.id).expect(200)

        expect(asked.body.data).toEqual(notAsked.body.data)
      })

      it('is decided for each caller and each request, never carried over', async () => {
        const { task } = await seedFullTask()
        const itemsToken = tokenWithPermissionNames(PERMISSIONS.READ, OPTIONAL.ITEMS)
        const asked = { includeItems: 'true' }

        const first = await readAs(itemsToken, task.id, asked).expect(200)
        const second = await readAs(readerToken, task.id, asked).expect(200)
        const third = await readAs(itemsToken, task.id, asked).expect(200)

        expect(nested(first, FIELD.taskItems)).toHaveLength(2)
        expect(nested(second, FIELD.taskItems)).toEqual([])
        expect(nested(third, FIELD.taskItems)).toHaveLength(2)
      })
    })

    it('returns 404 when the task does not exist, whatever the caller may see', async () => {
      for (const token of [readerToken, fullToken]) {
        const res = await readAs(token, MISSING_ID, ALL_FLAGS).expect(404)
        expect(res.body.metadata.responseStatusInfo.errMsg).toContain('Task not found')
      }
    })

    it.each(BAD_IDS)('rejects the id %j with 400', async (id) => {
      await readTask(encodeURIComponent(id)).expect(400)
    })

    it.each<[string, Query]>([
      ['includeInstances', { includeInstances: 'maybe' }],
      ['includeItems', { includeItems: 'maybe' }],
      ['includeConfigs', { includeConfigs: 'maybe' }],
      ['includeHistory', { includeHistory: 'maybe' }],
      ['a flag in the wrong case', { includeItems: 'TRUE' }],
    ])('rejects an invalid %s value with 400, with or without the permissions', async (_label, query) => {
      const caller = await seedMember(1)
      const task = await seedTask(caller, 'ALPHA')

      // validation comes before the permission checks, so nobody gets a silent "nothing included" for a malformed flag
      await readAs(readerToken, task, query).expect(400)
      await readAs(fullToken, task, query).expect(400)
    })
  })

  describe('update', () => {
    it('changes only the fields that were sent', async () => {
      const caller = await seedMember(1)
      const task = await createTask(taskBody(caller, { priority: 'low', effort: 'small', taskArea: ['KITCHEN'] }))

      const res = await api().patch(taskUrl(task.id)).send({ title: 'RENAMED' }).expect(200)

      expect(res.body.data[0]).toMatchObject({
        id: task.id,
        title: 'RENAMED',
        description: 'ALL OF THEM',
        priority: 'low',
        effort: 'small',
        taskArea: ['KITCHEN'],
        assignedTo: caller,
        isActive: true,
      })
      expect(res.body.metadata.responseCrudInfo.updatedRowsCount).toBe(1)
    })

    it('changes several fields at once', async () => {
      const caller = await seedMember(1)
      const task = await createTask(taskBody(caller))

      const res = await api()
        .patch(taskUrl(task.id))
        .send({
          title: 'GARDEN',
          description: 'OUT BACK',
          priority: 'urgent',
          effort: 'large',
          taskArea: ['GARDEN', 'SHED'],
        })
        .expect(200)

      expect(res.body.data[0]).toMatchObject({
        title: 'GARDEN',
        description: 'OUT BACK',
        priority: 'urgent',
        effort: 'large',
        taskArea: ['GARDEN', 'SHED'],
      })
    })

    it('records the caller, and writes no audit row for an update that changes nothing', async () => {
      const caller = await seedMember(1)
      const task = await createTask(taskBody(caller))

      await api().patch(taskUrl(task.id)).send({ title: 'CLEAN WINDOWS' }).expect(200) // same value
      expect(await readAuditRows('tasks', task.id)).toEqual([{ action: 'INSERT', changedBy: ACTOR_ID }])

      await api().patch(taskUrl(task.id)).send({ title: 'RENAMED' }).expect(200)
      expect(await readAuditRows('tasks', task.id)).toEqual([
        { action: 'INSERT', changedBy: ACTOR_ID },
        { action: 'UPDATE', changedBy: ACTOR_ID },
      ])
    })

    it('leaves the instances alone when only unrelated fields change', async () => {
      const caller = await seedMember(1)
      const { task, ids } = await createWeekly(caller, { items: oneItem })

      await api().patch(taskUrl(task.id)).send({ title: 'RENAMED', priority: 'high', description: 'NEW' }).expect(200)

      expect(await instanceIds(task.id)).toEqual(ids)
    })

    describe('when the schedule changes', () => {
      it('regenerates the schedule when the start date moves later', async () => {
        const caller = await seedMember(1)
        const startDate = inDays(1.5)
        const { task, ids } = await createWeekly(caller, { startDate, items: oneItem })
        const newStart = plusDays(startDate, 15)

        await api().patch(taskUrl(task.id)).send({ startDate: newStart }).expect(200)

        // weekly from +16.5 days: 16.5, 23.5, ... 79.5: eleven instances, none of the old ones
        const instances = await instancesOf(task.id)
        expect(instances).toHaveLength(1)
        expect(instances[0]?.dueDate.toISOString()).toBe(new Date(newStart).toISOString())
        expect(instances.some((i) => ids.includes(i.id))).toBe(false)
      })

      it('removes the untouched instances after a new end date', async () => {
        const caller = await seedMember(1)
        const startDate = inDays(1.5)
        const { task } = await createWeekly(caller, { startDate })
        const endDate = plusDays(startDate, 20)

        await api().patch(taskUrl(task.id)).send({ endDate }).expect(200)

        const instances = await instancesOf(task.id)
        expect(instances).toHaveLength(1)
        expect(instances.every((i) => i.dueDate.getTime() <= Date.parse(endDate))).toBe(true)
      })

      it('returns 400 and changes nothing for an end date before the start date', async () => {
        const caller = await seedMember(1)
        const startDate = inDays(1.5)
        const { task, ids } = await createWeekly(caller, { startDate })

        await api()
          .patch(taskUrl(task.id))
          .send({ endDate: plusDays(startDate, -1) })
          .expect(400)

        expect(asSet(await instanceIds(task.id))).toEqual(asSet(ids))
      })

      it('does not regenerate anything for an inactive task', async () => {
        const caller = await seedMember(1)
        const { task, ids } = await createWeekly(caller, {}, 1)
        await api().patch(taskUrl(task.id)).send({ isActive: false }).expect(200)

        await api().patch(taskUrl(task.id)).send({ recurrence: 1 }).expect(200)

        expect(asSet(await instanceIds(task.id))).toEqual(asSet(ids)) // neither removed nor added
      })
    })

    describe('when the assignee changes', () => {
      it('moves the untouched future instances, and keeps history and individual reassignments', async () => {
        const caller = await seedMember(1)
        const other = await seedMember(2)
        const third = await seedMember(3)
        const { task, ids } = await createWeekly(caller)
        await queryTestDatabase('UPDATE task_instances SET assigned_to = $2 WHERE id = $1', [only(ids, 0), third])
        await completeInstance(only(ids, 0), caller)

        const res = await api().patch(taskUrl(task.id)).send({ assignedTo: other }).expect(200)
        expect(res.body.data[0].assignedTo).toBe(other)

        const instances = await instancesOf(task.id)
        expect(instances).toHaveLength(2) // the schedule itself did not change
        for (const instance of instances) {
          const expected = instance.id === only(ids, 0) ? third : instance.id === only(ids, 0) ? caller : other
          expect(instance.assignedTo).toBe(expected)
        }
      })

      it('does not bring back a one-time task that is finished', async () => {
        const caller = await seedMember(1)
        const other = await seedMember(2)
        const task = await createTask(taskBody(caller, { recurrence: 0 }))
        await completeInstance(only(await instanceIds(task.id), 0), caller)

        await api().patch(taskUrl(task.id)).send({ assignedTo: other }).expect(200)

        expect((await instancesOf(task.id)).map((i) => i.status)).toEqual(['completed'])
      })

      it('returns 400 and changes nothing when the new assignee does not exist', async () => {
        const caller = await seedMember(1)
        const task = await createTask(taskBody(caller))

        const res = await api().patch(taskUrl(task.id)).send({ assignedTo: MISSING_ID }).expect(400)

        expect(res.body.metadata.responseStatusInfo.errMsg).toContain('Assignee not found')
        expect((await readTask(task.id).expect(200)).body.data[0].assignedTo).toBe(caller)
      })
    })

    describe('activation', () => {
      it('generates the instances when an inactive task is activated', async () => {
        const caller = await seedMember(1)
        const { task } = await createWeekly(caller, { isActive: false, items: oneItem }, 0)

        await api().patch(taskUrl(task.id)).send({ isActive: true }).expect(200)

        expect(await instanceIds(task.id)).toHaveLength(1)
        expect(await countFor('task_instance_items', task.id)).toBe(1)
      })

      it('keeps the existing instances when a task is deactivated', async () => {
        const caller = await seedMember(1)
        const { task, ids } = await createWeekly(caller)

        const res = await api().patch(taskUrl(task.id)).send({ isActive: false }).expect(200)

        expect(res.body.data[0].isActive).toBe(false)
        expect(asSet(await instanceIds(task.id))).toEqual(asSet(ids))
      })
    })

    describe('validation', () => {
      it.each<[string, Json]>([
        ['an empty body', {}],
        ['a body with only unknown fields', { id: '1', createdBy: 1 }],
        ['an empty title', { title: '' }],
        ['a whitespace title', { title: '   ' }],
        ['an unknown recurrence', { recurrence: 'hourly' }],
        ['a recurrence that is not a whole number', { recurrence: 1.5 }],
        ['an unknown priority', { priority: 'critical' }],
        ['an unknown effort', { effort: 'huge' }],
        ['a task area that is not a list', { taskArea: 'kitchen' }],
        ['a malformed assignee', { assignedTo: 'abc' }],
        ['a start date without a time', { startDate: '2026-03-10' }],
        ['an end date that is not a date', { endDate: 'later' }],
        ['a non-boolean isActive', { isActive: 'no' }],
      ])('rejects %s with 400, and changes nothing', async (_label, body) => {
        const caller = await seedMember(1)
        const task = await createTask(taskBody(caller))

        await api().patch(taskUrl(task.id)).send(body).expect(400)

        expect((await readTask(task.id).expect(200)).body.data[0]).toMatchObject({
          title: 'CLEAN WINDOWS',
          priority: 'medium',
          isActive: true,
        })
      })

      it('returns 404 when the task does not exist', async () => {
        const res = await api().patch(taskUrl(MISSING_ID)).send({ title: 'x' }).expect(404)
        expect(res.body.metadata.responseStatusInfo.errMsg).toContain('Task not found')
      })

      it.each(BAD_IDS)('rejects the id %j with 400', async (id) => {
        await api()
          .patch(taskUrl(encodeURIComponent(id)))
          .send({ title: 'x' })
          .expect(400)
      })
    })
  })

  describe('delete', () => {
    it('deletes a task together with its checklist, reminders, instances and their checklists', async () => {
      const caller = await seedMember(1)
      const { task } = await createWeekly(caller, {
        items: oneItem,
        notificationConfigs: [{ leadTime: '1 day', sendTime: '08:00' }],
      })
      const other = await createTask(taskBody(caller, { title: 'Other task', items: oneItem }))

      const res = await api().delete(taskUrl(task.id)).expect(200)
      expect(res.body.data).toEqual([])
      expect(res.body.metadata.responseCrudInfo.deletedRowsCount).toBe(1)

      for (const table of ['task_items', 'notification_configs', 'task_instances', 'task_instance_items']) {
        expect(await countFor(table, task.id)).toBe(0)
      }
      await readTask(task.id).expect(404)
      await api().delete(taskUrl(task.id)).expect(404) // second delete

      // the other task is untouched
      expect(await countFor('task_items', other.id)).toBe(1)
      expect(await countFor('task_instances', other.id)).toBe(1)
    })

    it('attributes the deletion of the task and everything under it to the caller', async () => {
      const caller = await seedMember(1)
      const { task } = await createWeekly(caller, { items: oneItem })

      await api().delete(taskUrl(task.id)).expect(200)

      expect(await readAuditRows('tasks', task.id)).toEqual([
        { action: 'INSERT', changedBy: ACTOR_ID },
        { action: 'DELETE', changedBy: ACTOR_ID },
      ])
      expect(await auditCount('task_items', 'DELETE')).toBe(1)
      expect(await auditCount('task_instances', 'DELETE')).toBe(1)
      expect(await auditCount('task_instance_items', 'DELETE')).toBe(1)
    })

    it('returns 409 and keeps everything once notification logs refer to the task', async () => {
      const caller = await seedMember(1)
      const { task, ids } = await createWeekly(caller, {
        items: oneItem,
        notificationConfigs: [{ leadTime: '1 day', sendTime: '08:00' }],
      })
      await seedLog({ type: 'manual', taskId: task.id, instanceId: only(ids, 0), recipientId: caller })

      await api().delete(taskUrl(task.id)).expect(409)

      // the cascade was rolled back with the failed delete
      await readTask(task.id).expect(200)
      expect(await countFor('task_items', task.id)).toBe(1)
      expect(await countFor('notification_configs', task.id)).toBe(1)
      expect(await countFor('task_instance_items', task.id)).toBe(1)

      // the supported way to retire it
      await api().patch(taskUrl(task.id)).send({ isActive: false }).expect(200)
    })

    it('returns 404 when the task does not exist', async () => {
      const res = await api().delete(taskUrl(MISSING_ID)).expect(404)
      expect(res.body.metadata.responseStatusInfo.errMsg).toContain('Task not found')
    })

    it.each(BAD_IDS)('rejects the id %j with 400', async (id) => {
      await api()
        .delete(taskUrl(encodeURIComponent(id)))
        .expect(400)
    })
  })

  describe('authentication', () => {
    it('rejects a missing token with 401 and sets WWW-Authenticate', async () => {
      await request(app)
        .get(tasksUrl)
        .expect(401)
        .expect('WWW-Authenticate', /Bearer/)
      await request(app).post(tasksUrl).send({}).expect(401)
      await request(app).get(taskUrl('1')).expect(401)
      await request(app).patch(taskUrl('1')).send({ title: 'x' }).expect(401)
      await request(app).delete(taskUrl('1')).expect(401)
    })

    it('rejects a token the auth service refuses with 401', async () => {
      await authenticated(app, testAuthTokens.invalid).get(tasksUrl).expect(401)
    })

    it('rejects a token issued for another platform with 403', async () => {
      await authenticated(app, testAuthTokens.wrongPlatform).get(tasksUrl).expect(403)
    })

    it('fails closed with 503 when the auth service errors', async () => {
      await authenticated(app, testAuthTokens.authDown).get(tasksUrl).expect(503)
    })
  })

  describe('authorization', () => {
    const routes: readonly {
      method: 'get' | 'post' | 'patch' | 'delete'
      url: string
      action: Action
      body?: Json
    }[] = [
      { method: 'post', url: tasksUrl, action: 'CREATE', body: {} },
      { method: 'get', url: tasksUrl, action: 'READ' },
      { method: 'get', url: taskUrl('1'), action: 'READ' },
      { method: 'get', url: `${tasksUrl}/task-areas`, action: 'READ' },
      { method: 'patch', url: taskUrl('1'), action: 'UPDATE', body: { title: 'x' } },
      { method: 'delete', url: taskUrl('1'), action: 'DELETE' },
    ]

    // Tokens are registered with the stubbed auth service, so build them inside the test, not in the table
    const call = (method: (typeof routes)[number]['method'], target: string, token: string, body?: Json) => {
      const req = authenticated(app, token)[method](target)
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

      const other = action === 'READ' ? PERMISSIONS.UPDATE : PERMISSIONS.READ
      const wrong = await call(method, url, tokenWithPermissionNames(other), body)
      expect(wrong.status).toBe(403)
    })

    it('does not create anything when the permission check fails', async () => {
      const caller = await seedMember(1)

      await authenticated(app, tokenWithPermissionNames(PERMISSIONS.READ))
        .post(tasksUrl)
        .send(taskBody(caller, { recurrence: 7, items: oneItem }))
        .expect(403)

      for (const table of ['tasks', 'task_items', 'task_instances', 'task_instance_items']) {
        expect(await countAll(table)).toBe(0)
      }
    })
  })

  describe('task areas', () => {
    it('returns empty task areas when there are no tasks', async () => {
      const res = await readTaskAreas().expect(200)
      expect(res.body.data).toEqual([])
    })

    it('returns empty task areas when there are no task areas', async () => {
      const caller = await seedMember(1)
      await seedTask(caller, 'ALPHA')
      await seedTask(caller, 'BRAVO')
      await seedTask(caller, 'CHARLIE')
      const res = await readTaskAreas().expect(200)
      expect(res.body.data).toEqual([])
    })

    it('returns the task areas in alphabetical order, without duplicates', async () => {
      const caller = await seedMember(1)
      await seedTask(caller, 'ALPHA', ['GARDEN', 'PORCH'])
      await seedTask(caller, 'BRAVO', ['KITCHEN'])
      await seedTask(caller, 'CHARLIE', ['GARDEN'])
      const res = await readTaskAreas().expect(200)
      expect(res.body.data).toEqual(['GARDEN', 'KITCHEN', 'PORCH'])
    })
  })
})
