import type { Express } from 'express'
import request from 'supertest'
import { permissions } from 'task-service-common'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { ACTOR_ID, BAD_IDS, CALLER_EMAIL, MISSING_ID } from './support/constants'
import {
  closeTestDatabase,
  initializeTestDatabase,
  queryTestDatabase,
  readAuditRows,
  resetTestDatabase,
} from './support/database'
import { outbox, stubNotificationService } from './support/notification'
import {
  authenticated,
  restoreAuthService,
  stubAuthService,
  testAuthTokens,
  tokenWithPermissionNames,
} from './support/security'
import { seedInstance, seedInstanceItem, seedLog, seedMember, seedTask, seedTaskItem } from './support/seed'

vi.mock('@/database/drizzle', async () => {
  const { getTestDatabase } = await import('./support/database')
  return {
    db: getTestDatabase(),
    isDbReady: async () => true,
  }
})

const DUE = '2026-03-10T09:00:00Z'

const PERMISSIONS = {
  CREATE: permissions.taskInstances.create,
  READ: permissions.taskInstances.read,
  UPDATE: permissions.taskInstances.update,
  DELETE: permissions.taskInstances.delete,
  COMPLETE: permissions.taskInstances.complete,
  REOPEN: permissions.taskInstances.reopen,
  SKIP: permissions.taskInstances.skip,
  NOTIFY: permissions.taskInstances.notify,
} as const
const OPTIONAL = {
  ITEMS: permissions.taskInstanceItems.read,
  AUDIT: permissions.taskInstances.audit,
  TASK: permissions.tasks.read,
} as const
type Action = keyof typeof PERMISSIONS

type Json = Record<string, unknown>
type Query = Record<string, string | number>

const base = '/api/v1/task-instances'
const url = (id: string) => `${base}/${id}`
const actionUrl = (id: string, name: 'complete' | 'skip' | 'reopen' | 'notify') => `${url(id)}/${name}`

describe('task instances HTTP integration', () => {
  let app: Express
  let allToken: string
  let readerToken: string // instance read only
  let itemsToken: string // + checklist
  let auditToken: string // + history
  let taskToken: string // + task details
  let allReaderToken: string // all of them

  const ITEMS_FIELD = 'taskInstanceItems'
  const TASK_MARKER = 'CLEAN WINDOWS'

  let membersCache: { clear(): void }

  beforeAll(async () => {
    stubAuthService()
    stubNotificationService()
    allToken = tokenWithPermissionNames(...Object.values(PERMISSIONS))
    readerToken = tokenWithPermissionNames(PERMISSIONS.READ)
    itemsToken = tokenWithPermissionNames(PERMISSIONS.READ, OPTIONAL.ITEMS)
    auditToken = tokenWithPermissionNames(PERMISSIONS.READ, OPTIONAL.AUDIT)
    taskToken = tokenWithPermissionNames(PERMISSIONS.READ, OPTIONAL.TASK)
    allReaderToken = tokenWithPermissionNames(PERMISSIONS.READ, OPTIONAL.ITEMS, OPTIONAL.AUDIT, OPTIONAL.TASK)
    await initializeTestDatabase()
    ;({ membersCache } = await import('@/config/cache'))
    const { createApp } = await import('../src/app')
    app = await createApp(true)
  })

  afterAll(async () => {
    restoreAuthService()
    await closeTestDatabase()
  })

  beforeEach(async () => {
    await resetTestDatabase()
    membersCache.clear() // the caller lookup uses the members snapshot, which would otherwise leak between tests
    outbox.sent.length = 0
    outbox.status = 200
    outbox.body = 'accepted'
  })

  const api = () => authenticated(app, allToken)
  const readInstance = (id: string, query: Query = {}) => api().get(url(id)).query(query)
  const readInstances = (query: Query = {}) => api().get(base).query(query)
  const idsOf = (res: { body: { data: { id: string }[] } }) => res.body.data.map((i) => i.id)

  // ---- direct database reads, so assertions don't depend on the API under test ----

  async function instanceRow(id: string) {
    const [row] = await queryTestDatabase<{
      status: string
      completed_by: string | number | bigint
      completed_at: Date | string | null
    }>('SELECT status, completed_by, completed_at FROM task_instances WHERE id = $1', [id])
    if (!row) throw new Error(`Instance ${id} not found`)
    return {
      status: row.status,
      completedBy: row.completed_by === null ? '' : String(row.completed_by),
      completedAt: row.completed_at === null ? '' : String(row.completed_at),
    }
  }

  async function itemRows(instanceId: string) {
    const rows = await queryTestDatabase<{ is_completed: boolean; completed_by: string | number | bigint | null }>(
      'SELECT is_completed, completed_by FROM task_instance_items WHERE task_instance_id = $1 ORDER BY position',
      [instanceId],
    )
    return rows.map((r) => ({
      isCompleted: r.is_completed,
      completedBy: r.completed_by === null ? null : String(r.completed_by),
    }))
  }

  async function count(sql: string, params: unknown[]): Promise<number> {
    const [row] = await queryTestDatabase<{ n: number | string | bigint }>(sql, params)
    return Number(row?.n ?? 0)
  }
  const instancesOfTask = (taskId: string) =>
    count('SELECT count(*)::int AS n FROM task_instances WHERE task_id = $1', [taskId])
  const itemsOfInstance = (instanceId: string) =>
    count('SELECT count(*)::int AS n FROM task_instance_items WHERE task_instance_id = $1', [instanceId])

  async function logRows(instanceId: string) {
    const rows = await queryTestDatabase<{
      notification_type: string
      status: string
      recipient_member_id: string | number | bigint
      notification_config_id: string | number | bigint | null
      attempt_count: number
      error_details: string | null
      provider_response: string | null
    }>(
      `SELECT notification_type, status, recipient_member_id, notification_config_id, attempt_count,
              error_details, provider_response
       FROM notification_logs WHERE task_instance_id = $1 ORDER BY id`,
      [instanceId],
    )
    return rows.map((r) => ({
      type: r.notification_type,
      status: r.status,
      recipientId: String(r.recipient_member_id),
      configId: r.notification_config_id === null ? null : String(r.notification_config_id),
      attempts: r.attempt_count,
      errorDetails: r.error_details,
      providerResponse: r.provider_response,
    }))
  }

  // ---- fixtures, inserted directly ----

  /** The caller is the assignee. Items are copies of task items, as the API would create them. */
  async function seedWorld(titles: string[] = [], opts: { dueDate?: string; callerEmail?: string } = {}) {
    const caller = await seedMember(1, opts.callerEmail ?? CALLER_EMAIL)
    const task = await seedTask(caller, 'CLEAN WINDOWS')
    const instance = await seedInstance(task, caller, opts.dueDate ?? DUE)

    const items: { id: string; title: string; position: number; taskItemId: string }[] = []
    for (const [i, title] of titles.entries()) {
      const position = i + 1
      const taskItemId = await seedTaskItem(task, title, position)
      const id = await seedInstanceItem({ taskId: task, instanceId: instance, taskItemId, title, position })
      items.push({ id, title, position, taskItemId })
    }
    return { caller, task, instance, items }
  }
  type World = Awaited<ReturnType<typeof seedWorld>>

  const forceStatus = (id: string, status: 'skipped') =>
    queryTestDatabase(`UPDATE task_instances SET status = $2 WHERE id = $1`, [id, status])

  async function forceCompleted(w: World) {
    await queryTestDatabase(
      `UPDATE task_instance_items SET is_completed = true, completed_by = $2, completed_at = now()
       WHERE task_instance_id = $1`,
      [w.instance, w.caller],
    )
    await queryTestDatabase(
      `UPDATE task_instances SET status = 'completed', completed_by = $2, completed_at = now() WHERE id = $1`,
      [w.instance, w.caller],
    )
  }

  /** A task with a template checklist: three active items and one retired. Creating instances copies the active ones. */
  async function seedTemplate() {
    const caller = await seedMember(1, CALLER_EMAIL)
    const task = await seedTask(caller, 'CLEAN WINDOWS')
    const titles = ['LIVING ROOM', 'KITCHEN', 'BEDROOM', 'RETIRED']
    const taskItemIds: string[] = []
    for (const [i, title] of titles.entries()) taskItemIds.push(await seedTaskItem(task, title, i + 1))
    await queryTestDatabase('UPDATE task_items SET is_active = false WHERE id = $1', [taskItemIds[3]])
    return { caller, task }
  }

  const only = <T>(list: T[], index: number): T => {
    const value = list[index]
    if (value === undefined) throw new Error(`No element at index ${index}`)
    return value
  }

  // =========================================================================================

  describe('create', () => {
    it('creates an occurrence with the original due date and the task assignee', async () => {
      const { caller, task } = await seedWorld()

      const res = await api()
        .post(base)
        .send({ taskId: task, dueDate: '2026-04-01T09:00:00Z', status: 'pending' })
        .expect(200)

      expect(res.body.data).toHaveLength(1)
      expect(res.body.data[0]).toMatchObject({
        id: expect.any(String),
        taskId: task,
        dueDate: '2026-04-01T09:00:00.000Z',
        originalDueDate: '2026-04-01T09:00:00.000Z',
        assignedTo: caller,
        originalAssignedTo: caller,
        status: 'pending',
        notes: '',
        completedBy: '',
        completedAt: '',
        createdBy: ACTOR_ID,
        updatedBy: ACTOR_ID,
      })
    })

    it('uses the assignee and notes from the request when given', async () => {
      const { task } = await seedWorld()
      const other = await seedMember(2)

      const res = await api()
        .post(base)
        .send({
          taskId: task,
          dueDate: '2026-04-01T09:00:00Z',
          assignedTo: other,
          notes: 'BRING A LADDER',
          status: 'pending',
        })
        .expect(200)

      expect(res.body.data[0]).toMatchObject({ assignedTo: other, notes: 'BRING A LADDER' })
    })

    it('copies the active template items, in order, and counts them in the inserted rows', async () => {
      const { task } = await seedTemplate()

      const res = await api().post(base).send({ taskId: task, dueDate: DUE, status: 'pending' }).expect(200)

      expect(res.body.metadata.responseCrudInfo.insertedRowsCount).toBe(1 + 3)
      expect(res.body.data[0].taskInstanceItems.map((i: { title: string }) => i.title)).toEqual([
        'LIVING ROOM',
        'KITCHEN',
        'BEDROOM',
      ])
      expect(res.body.data[0].taskInstanceItems[0]).toMatchObject({ isCompleted: false, position: 1 })
      expect(await itemRows(res.body.data[0].id)).toHaveLength(3)
    })

    it('creates an instance without items for a task without a checklist', async () => {
      const { task } = await seedWorld()

      const res = await api()
        .post(base)
        .send({ taskId: task, dueDate: '2026-04-01T09:00:00Z', status: 'pending' })
        .expect(200)
      expect(res.body.metadata.responseCrudInfo.insertedRowsCount).toBe(1)
      expect(res.body.data[0].taskInstanceItems ?? []).toEqual([])
    })

    it('attributes the instance and every copied item to the caller', async () => {
      const { task } = await seedTemplate()

      const res = await api().post(base).send({ taskId: task, dueDate: DUE, status: 'pending' }).expect(200)
      const id = res.body.data[0].id

      expect(await readAuditRows('task_instances', id)).toEqual([{ action: 'INSERT', changedBy: ACTOR_ID }])
      expect(
        await count(
          `SELECT count(*)::int AS n FROM audit_logs
           WHERE table_name = 'task_instance_items' AND action = 'INSERT' AND changed_by = $1`,
          [Number(ACTOR_ID)],
        ),
      ).toBe(3)
    })

    it('ignores id, status, original values and audit fields sent by the client', async () => {
      const { task } = await seedWorld()
      const other = await seedMember(2)

      const res = await api()
        .post(base)
        .send({
          taskId: task,
          dueDate: '2026-04-01T09:00:00Z',
          id: '77',
          status: 'completed',
          completedBy: other,
          originalDueDate: '2026-05-05T09:00:00Z',
          originalAssignedTo: other,
          createdBy: 999,
        })
        .expect(400)

      expect(res.body.data).toEqual([])
      expect(res.body.metadata.responseStatusInfo.errMsg).toContain(
        'Unrecognized keys: "id", "originalDueDate", "originalAssignedTo", "createdBy"',
      )
    })

    describe('the task date window', () => {
      it('accepts a due date on the first and the last day of the window', async () => {
        const { task } = await seedWorld()
        await queryTestDatabase(`UPDATE tasks SET end_date = '2026-06-30T00:00:00Z' WHERE id = $1`, [task])

        await api().post(base).send({ taskId: task, dueDate: '2026-01-01T00:00:00Z', status: 'pending' }).expect(200)
        await api().post(base).send({ taskId: task, dueDate: '2026-06-30T00:00:00Z', status: 'pending' }).expect(200)
      })

      it('rejects a due date before the task starts', async () => {
        const { task } = await seedWorld()

        await api().post(base).send({ taskId: task, dueDate: '2025-12-31T09:00:00Z' }).expect(400)
        expect(await instancesOfTask(task)).toBe(1) // only the seeded one
      })

      it('rejects a due date after the task ends', async () => {
        const { task } = await seedWorld()
        await queryTestDatabase(`UPDATE tasks SET end_date = '2026-06-30T00:00:00Z' WHERE id = $1`, [task])

        await api().post(base).send({ taskId: task, dueDate: '2026-07-01T09:00:00Z' }).expect(400)
      })
    })

    describe('uniqueness of the due date per task', () => {
      it('returns 409 for a second instance on the same due date, and creates nothing', async () => {
        const { task } = await seedTemplate()
        await api().post(base).send({ taskId: task, dueDate: DUE, status: 'pending' }).expect(200)

        await api().post(base).send({ taskId: task, dueDate: DUE, status: 'pending' }).expect(409)
        expect(await instancesOfTask(task)).toBe(1)
      })

      it('allows another date on the same task, and the same date on another task', async () => {
        const first = await seedWorld()
        const otherMember = await seedMember(2)
        const otherTask = await seedTask(otherMember, 'Other task')

        await api()
          .post(base)
          .send({ taskId: first.task, dueDate: '2026-04-01T09:00:00Z', status: 'pending' })
          .expect(200)
        await api()
          .post(base)
          .send({ taskId: first.task, dueDate: '2026-04-08T09:00:00Z', status: 'pending' })
          .expect(200)
        await api().post(base).send({ taskId: otherTask, dueDate: DUE, status: 'pending' }).expect(200) // same date as first.instance
      })
    })

    it('returns 404 when the task does not exist', async () => {
      const res = await api().post(base).send({ taskId: MISSING_ID, dueDate: DUE, status: 'pending' }).expect(404)
      expect(res.body.metadata.responseStatusInfo.errMsg).toContain('Task not found')
    })

    it('returns 409 and creates nothing when the assignee does not exist', async () => {
      const { task } = await seedWorld()

      await api()
        .post(base)
        .send({ taskId: task, dueDate: '2026-04-01T09:00:00Z', assignedTo: MISSING_ID, status: 'pending' })
        .expect(409)
      expect(await instancesOfTask(task)).toBe(1)
    })

    it.each<[string, Json]>([
      ['an empty body', {}],
      ['a missing task id', { dueDate: DUE }],
      ['a missing due date', { taskId: '1' }],
      ['a malformed task id', { taskId: 'abc', dueDate: DUE }],
      ['a zero task id', { taskId: '0', dueDate: DUE }],
      ['a numeric task id', { taskId: 1, dueDate: DUE }],
      ['a due date without a time', { taskId: '1', dueDate: '2026-03-10' }],
      ['a due date that is not a date', { taskId: '1', dueDate: 'tomorrow' }],
      ['a malformed assignee', { taskId: '1', dueDate: DUE, assignedTo: 'abc' }],
      ['numeric notes', { taskId: '1', dueDate: DUE, notes: 123 }],
    ])('rejects %s with 400', async (_label, body) => {
      const res = await api().post(base).send(body).expect(400)
      expect(res.body.data).toEqual([])
    })

    it('rejects a malformed JSON body with 400', async () => {
      await api().post(base).set('Content-Type', 'application/json').send('{"taskId": ').expect(400)
    })
  })

  describe('list', () => {
    /**
     * Two tasks, four instances:
     *   i1  task1  A  03-10  pending
     *   i2  task1  B  03-17  completed
     *   i3  task2  B  03-12  pending
     *   i4  task2  A  03-24  skipped
     * Ordered by due date: i1, i3, i2, i4. A is the caller.
     */
    async function seedFixture() {
      const a = await seedMember(1, CALLER_EMAIL)
      const b = await seedMember(2)
      const task1 = await seedTask(a, 'Task 1')
      const task2 = await seedTask(b, 'Task 2')
      const i1 = await seedInstance(task1, a, '2026-03-10T09:00:00Z')
      const i2 = await seedInstance(task1, b, '2026-03-17T09:00:00Z')
      const i3 = await seedInstance(task2, b, '2026-03-12T09:00:00Z')
      const i4 = await seedInstance(task2, a, '2026-03-24T09:00:00Z')

      await queryTestDatabase(
        `UPDATE task_instances SET status = 'completed', completed_by = $2, completed_at = now() WHERE id = $1`,
        [i2, a],
      )
      await forceStatus(i4, 'skipped')
      return { a, b, task1, task2, i1, i2, i3, i4 }
    }
    type Fixture = Awaited<ReturnType<typeof seedFixture>>

    it('returns an empty page with zero totals when there are no instances', async () => {
      const res = await readInstances().expect(200)
      expect(res.body.data).toEqual([])
      expect(res.body.metadata.responsePageInfo).toMatchObject({ totalItems: 0, totalPages: 0 })
    })

    it('returns every instance ordered by due date, with default pagination', async () => {
      const f = await seedFixture()

      const res = await readInstances().expect(200)
      expect(idsOf(res)).toEqual([f.i1, f.i3, f.i2, f.i4])
      expect(res.body.metadata.responsePageInfo).toMatchObject({
        totalItems: 4,
        totalPages: 1,
        pageNumber: 1,
        perPage: 50,
      })
    })

    it('maps each instance', async () => {
      const f = await seedFixture()

      const res = await readInstances({ taskId: f.task2, status: 'skipped' }).expect(200)
      expect(res.body.data[0]).toMatchObject({
        id: f.i4,
        taskId: f.task2,
        assignedTo: f.a,
        status: 'skipped',
        dueDate: '2026-03-24T09:00:00.000Z',
      })
    })

    it('breaks ties on identical due dates by id', async () => {
      const a = await seedMember(1)
      const task1 = await seedTask(a, 'Task 1')
      const task2 = await seedTask(a, 'Task 2')
      const first = await seedInstance(task1, a, DUE)
      const second = await seedInstance(task2, a, DUE)

      const res = await readInstances().expect(200)
      expect(idsOf(res)).toEqual([first, second])
    })

    describe('filters', () => {
      it.each<[string, (f: Fixture) => Query, (f: Fixture) => string[]]>([
        ['task 1', (f) => ({ taskId: f.task1 }), (f) => [f.i1, f.i2]],
        ['task 2', (f) => ({ taskId: f.task2 }), (f) => [f.i3, f.i4]],
        ['assignee A', (f) => ({ assignedTo: f.a }), (f) => [f.i1, f.i4]],
        ['assignee B', (f) => ({ assignedTo: f.b }), (f) => [f.i3, f.i2]],
        ['all assignees', () => ({ assignedTo: 'all' }), (f) => [f.i1, f.i3, f.i2, f.i4]],
        ['status pending', () => ({ status: 'pending' }), (f) => [f.i1, f.i3]],
        ['status completed', () => ({ status: 'completed' }), (f) => [f.i2]],
        ['status skipped', () => ({ status: 'skipped' }), (f) => [f.i4]],
        ['due from 03-12 (inclusive)', () => ({ dueFrom: '2026-03-12T09:00:00Z' }), (f) => [f.i3, f.i2, f.i4]],
        ['due to 03-17 (inclusive)', () => ({ dueTo: '2026-03-17T09:00:00Z' }), (f) => [f.i1, f.i3, f.i2]],
        [
          'a due range',
          () => ({ dueFrom: '2026-03-12T09:00:00Z', dueTo: '2026-03-17T09:00:00Z' }),
          (f) => [f.i3, f.i2],
        ],
        ['task 2 and pending', (f) => ({ taskId: f.task2, status: 'pending' }), (f) => [f.i3]],
        ['task 2 and all assignees', (f) => ({ taskId: f.task2, assignedTo: 'all' }), (f) => [f.i3, f.i4]],
      ])('filters by %s', async (_label, query, expected) => {
        const f = await seedFixture()
        const wanted = expected(f)

        const res = await readInstances(query(f)).expect(200)
        expect(idsOf(res)).toEqual(wanted)
        expect(res.body.metadata.responsePageInfo.totalItems).toBe(wanted.length) // totals follow the filter
      })

      it('combines all filters and includes both due-date boundaries', async () => {
        const f = await seedFixture()

        const res = await readInstances({
          taskId: f.task2,
          assignedTo: f.b,
          status: 'pending',
          dueFrom: '2026-03-12T09:00:00Z',
          dueTo: '2026-03-12T09:00:00Z',
        }).expect(200)

        expect(idsOf(res)).toEqual([f.i3])
        expect(res.body.metadata.responsePageInfo).toMatchObject({
          totalItems: 1,
          totalPages: 1,
          pageNumber: 1,
          perPage: 50,
        })
      })

      it('returns an empty page, not an error, when nothing matches', async () => {
        const f = await seedFixture()

        const none = await readInstances({ taskId: f.task1, status: 'skipped' }).expect(200)
        expect(none.body.data).toEqual([])
        expect(none.body.metadata.responsePageInfo.totalItems).toBe(0)

        await readInstances({ taskId: MISSING_ID }).expect(200)
        await readInstances({ assignedTo: MISSING_ID }).expect(200)
        const inverted = await readInstances({ dueFrom: '2026-12-01T00:00:00Z', dueTo: '2026-01-01T00:00:00Z' })
        expect(inverted.status).toBe(200)
        expect(inverted.body.data).toEqual([])
      })

      it('fails when "me" has no matching member, and does not fall back to all instances', async () => {
        await seedFixture()
        await queryTestDatabase('UPDATE members SET email = $1 WHERE email = $2', [
          'renamed@example.test',
          CALLER_EMAIL,
        ])
        membersCache.clear()

        const res = await readInstances({ assignedTo: 'me' })
        expect(res.status).toBeGreaterThanOrEqual(400)
        expect(res.status).toBeLessThan(500)
      })
    })

    describe('pagination', () => {
      it('pages through the instances in order', async () => {
        const f = await seedFixture()

        const page1 = await readInstances({ page: 1, limit: 2 }).expect(200)
        const page2 = await readInstances({ page: 2, limit: 2 }).expect(200)

        expect(idsOf(page1)).toEqual([f.i1, f.i3])
        expect(idsOf(page2)).toEqual([f.i2, f.i4])
        expect(page2.body.metadata.responsePageInfo).toMatchObject({
          totalItems: 4,
          totalPages: 2,
          pageNumber: 2,
          perPage: 2,
        })
      })

      it('returns an empty page, not an error, past the last page', async () => {
        await seedFixture()

        const res = await readInstances({ page: 9, limit: 2 }).expect(200)
        expect(res.body.data).toEqual([])
        expect(res.body.metadata.responsePageInfo).toMatchObject({ totalItems: 4, totalPages: 2, pageNumber: 9 })
      })
    })

    it.each<[string, Query]>([
      ['page 0', { page: 0 }],
      ['a negative page', { page: -1 }],
      ['a fractional page', { page: '1.5' }],
      ['limit 0', { limit: 0 }],
      ['a limit above the maximum', { limit: 1001 }],
      ['a non-numeric limit', { limit: 'xy' }],
      ['a malformed taskId', { taskId: 'abc' }],
      ['a zero taskId', { taskId: '0' }],
      ['a malformed assignee', { assignedTo: 'you' }],
      ['"me" in the wrong case', { assignedTo: 'ME' }],
      ['a zero assignee', { assignedTo: '0' }],
      ['an unknown status', { status: 'done' }],
      ['a status in the wrong case', { status: 'PENDING' }],
      ['a date without a time', { dueFrom: '2026-03-01' }],
      ['a non-date dueTo', { dueTo: 'yesterday' }],
    ])('rejects %s with 400', async (_label, query) => {
      const res = await readInstances(query).expect(400)
      expect(res.body.data).toEqual([])
    })

    it('rejects a repeated query key with 400', async () => {
      await api().get(`${base}?status=pending&status=skipped`).expect(400)
    })
  })

  describe('read', () => {
    const readAs = (token: string, id: string, query: Query = {}) => authenticated(app, token).get(url(id)).query(query)
    const itemsOf = (res: { body: { data: Json[] } }) => (res.body.data[0]?.[ITEMS_FIELD] ?? []) as { title: string }[]
    const historyOf = (res: { body: { data: Json[] } }) => (res.body.data[0]?.history ?? []) as { action: string }[]
    const previousInstancesOf = (res: { body: { data: Json[] } }) =>
      (res.body.data[0]?.previousInstances ?? []) as { id: string; status: string }[]
    const bodyText = (res: { body: unknown }) => JSON.stringify(res.body)

    it('returns an instance without items or history by default', async () => {
      const w = await seedWorld(['A', 'B'])

      const res = await readInstance(w.instance).expect(200)
      expect(res.body.data).toHaveLength(1)
      expect(res.body.data[0]).toMatchObject({ id: w.instance, taskId: w.task, status: 'pending' })
      expect(itemsOf(res)).toEqual([])
      expect(historyOf(res)).toEqual([])
    })

    it('shows the completion state of the instance', async () => {
      const w = await seedWorld()
      await forceCompleted(w)

      const res = await readInstance(w.instance).expect(200)
      expect(res.body.data[0]).toMatchObject({ status: 'completed', completedBy: w.caller })
      expect(res.body.data[0].completedAt).toEqual(expect.any(String))
    })

    describe('previous instances (includePrevInstances)', () => {
      async function seedPreviousInstances() {
        const w = await seedWorld()
        const completed = await seedInstance(w.task, w.caller, '2026-03-01T09:00:00Z')
        const skipped = await seedInstance(w.task, w.caller, '2026-03-05T09:00:00Z')
        const pending = await seedInstance(w.task, w.caller, '2026-03-07T09:00:00Z')

        await queryTestDatabase(
          `UPDATE task_instances
           SET status = 'completed', completed_by = $2, completed_at = now()
           WHERE id = $1`,
          [completed, w.caller],
        )
        await forceStatus(skipped, 'skipped')

        return { ...w, completed, skipped, pending }
      }

      it('includes the completed and skipped ones, but not those pending', async () => {
        const w = await seedPreviousInstances()

        const res = await readInstance(w.instance, { includePrevInstances: 'true' }).expect(200)
        expect(previousInstancesOf(res)).toEqual([
          expect.objectContaining({ id: w.skipped, status: 'skipped' }),
          expect.objectContaining({ id: w.completed, status: 'completed' }),
        ])
      })

      it('lists the latest due date first, whenever they were completed', async () => {
        const w = await seedPreviousInstances()
        const later = await seedInstance(w.task, w.caller, '2026-03-06T09:00:00Z')
        const earlier = await seedInstance(w.task, w.caller, '2026-02-20T09:00:00Z')
        await queryTestDatabase(
          `UPDATE task_instances
           SET status = 'completed', completed_by = $2, completed_at = CASE WHEN id = $1 THEN now() - interval '9 days' ELSE now() END
           WHERE id IN ($1, $3)`,
          [later, w.caller, earlier],
        )

        const res = await readInstance(w.instance, { includePrevInstances: 'true' }).expect(200)
        expect(previousInstancesOf(res).map((instance) => instance.id)).toEqual([
          later,
          w.skipped,
          w.completed,
          earlier,
        ])
      })
    })

    describe('the checklist (includeItems)', () => {
      it('is included, in order, for a caller with the checklist permission', async () => {
        const w = await seedWorld(['A', 'B', 'C'])

        const res = await readAs(itemsToken, w.instance, { includeItems: 'true' }).expect(200)
        expect(itemsOf(res).map((i) => i.title)).toEqual(['A', 'B', 'C'])
        expect(historyOf(res)).toEqual([])
      })

      it('is left out for a caller without the permission, who still gets the instance', async () => {
        const w = await seedWorld(['LIVING ROOM', 'KITCHEN'])

        // 200 and no items, not 403: asking for more than you may see is not an error
        const res = await readAs(readerToken, w.instance, { includeItems: 'true' }).expect(200)

        expect(res.body.data[0]).toMatchObject({ id: w.instance, status: 'pending' })
        expect(itemsOf(res)).toEqual([])
        expect(bodyText(res)).not.toContain('LIVING ROOM')
      })

      it('is not unlocked by the other optional permissions', async () => {
        const w = await seedWorld(['LIVING ROOM'])
        const everythingButItems = tokenWithPermissionNames(PERMISSIONS.READ, OPTIONAL.AUDIT, OPTIONAL.TASK)

        const res = await readAs(everythingButItems, w.instance, { includeItems: 'true' }).expect(200)
        expect(itemsOf(res)).toEqual([])
      })

      it('is left out when it is switched off, even for a caller who may see it', async () => {
        const w = await seedWorld(['A'])

        const res = await readAs(itemsToken, w.instance, { includeItems: 'false' }).expect(200)
        expect(itemsOf(res)).toEqual([])
      })

      it('does not unlock the instance itself: the checklist permission alone is not enough', async () => {
        const w = await seedWorld(['A'])
        const itemsOnly = tokenWithPermissionNames(OPTIONAL.ITEMS)

        await readAs(itemsOnly, w.instance, { includeItems: 'true' }).expect(403)
      })
    })

    describe('the history (includeHistory)', () => {
      it('is included, newest first, for a caller with the audit permission', async () => {
        const { task } = await seedWorld()
        const created = await api()
          .post(base)
          .send({ taskId: task, dueDate: '2026-04-01T09:00:00Z', status: 'pending' })
          .expect(200)
        const id = created.body.data[0].id
        await api().patch(url(id)).send({ notes: 'RESCHEDULED' }).expect(200)

        const res = await readAs(auditToken, id, { includeHistory: 'true' }).expect(200)
        expect(historyOf(res).map((h) => h.action)).toEqual(['UPDATE', 'INSERT'])
        expect(res.body.data[0].history[0]).toMatchObject({ changedBy: ACTOR_ID })
        expect(itemsOf(res)).toEqual([])
      })

      it('is left out for a caller without the permission, who still gets the instance', async () => {
        const { task } = await seedWorld()
        const created = await api()
          .post(base)
          .send({ taskId: task, dueDate: '2026-04-01T09:00:00Z', status: 'pending' })
          .expect(200)
        const id = created.body.data[0].id
        await api().patch(url(id)).send({ notes: 'RESCHEDULED' }).expect(200) // two entries to hide

        const res = await readAs(readerToken, id, { includeHistory: 'true' }).expect(200)

        expect(res.body.data[0]).toMatchObject({ id, notes: 'RESCHEDULED' })
        expect(historyOf(res)).toEqual([])
        expect(bodyText(res)).not.toMatch(/"(INSERT|UPDATE)"/) // no trace of the entries anywhere
      })

      it('is not unlocked by the other optional permissions', async () => {
        const w = await seedWorld(['A'])
        const everythingButAudit = tokenWithPermissionNames(PERMISSIONS.READ, OPTIONAL.ITEMS, OPTIONAL.TASK)

        const res = await readAs(everythingButAudit, w.instance, { includeHistory: 'true' }).expect(200)
        expect(historyOf(res)).toEqual([])
      })

      it('is left out when it is switched off, even for a caller who may see it', async () => {
        const w = await seedWorld()

        const res = await readAs(auditToken, w.instance, { includeHistory: 'false' }).expect(200)
        expect(historyOf(res)).toEqual([])
      })

      it('does not unlock the instance itself: the audit permission alone is not enough', async () => {
        const w = await seedWorld()
        const auditOnly = tokenWithPermissionNames(OPTIONAL.AUDIT)

        await readAs(auditOnly, w.instance, { includeHistory: 'true' }).expect(403)
      })
    })

    describe('both together', () => {
      it('includes both for a caller who may see both', async () => {
        const w = await seedWorld(['A'])
        const token = tokenWithPermissionNames(PERMISSIONS.READ, OPTIONAL.ITEMS, OPTIONAL.AUDIT)
        const res = await readAs(token, w.instance, { includeItems: 'true', includeHistory: 'true' }).expect(200)
        expect(itemsOf(res)).toHaveLength(1)
        expect(historyOf(res)).toHaveLength(1)
      })

      it('decides each part separately', async () => {
        const w = await seedWorld(['A'])
        const asked = { includeItems: 'true', includeHistory: 'true' }

        const itemsOnly = await readAs(itemsToken, w.instance, asked).expect(200)
        expect(itemsOf(itemsOnly)).toHaveLength(1)
        expect(historyOf(itemsOnly)).toEqual([])

        const historyOnly = await readAs(auditToken, w.instance, asked).expect(200)
        expect(itemsOf(historyOnly)).toEqual([])
        expect(historyOf(historyOnly)).toHaveLength(1)
      })

      it('answers a caller with neither permission exactly as if nothing had been asked for', async () => {
        const w = await seedWorld(['A', 'B'])

        const asked = await readAs(readerToken, w.instance, { includeItems: 'true', includeHistory: 'true' }).expect(
          200,
        )
        const notAsked = await readAs(readerToken, w.instance).expect(200)

        expect(asked.body.data).toEqual(notAsked.body.data)
      })

      it('is decided for each caller and each request, never carried over', async () => {
        const w = await seedWorld(['A'])
        const asked = { includeItems: 'true' }

        const first = await readAs(itemsToken, w.instance, asked).expect(200)
        const second = await readAs(readerToken, w.instance, asked).expect(200)
        const third = await readAs(itemsToken, w.instance, asked).expect(200)

        expect(itemsOf(first)).toHaveLength(1)
        expect(itemsOf(second)).toEqual([])
        expect(itemsOf(third)).toHaveLength(1)
      })
    })

    describe('the task details', () => {
      it('are included for a caller with the task permission, whatever is asked for', async () => {
        const w = await seedWorld()

        const res = await readAs(taskToken, w.instance).expect(200)
        expect(bodyText(res)).toContain(TASK_MARKER)
      })

      it.each([
        ['no optional permission', () => readerToken],
        [
          'the checklist and audit permissions',
          () => tokenWithPermissionNames(PERMISSIONS.READ, OPTIONAL.ITEMS, OPTIONAL.AUDIT),
        ],
      ])('are left out for a caller with %s', async (_label, token) => {
        const w = await seedWorld()

        const res = await readAs(token(), w.instance, { includeItems: 'true', includeHistory: 'true' }).expect(200)
        expect(res.body.data[0]).toMatchObject({ id: w.instance, taskId: w.task })
        expect(bodyText(res)).not.toContain(TASK_MARKER)
      })

      it('are not part of the default token either', async () => {
        const w = await seedWorld()

        const res = await readInstance(w.instance).expect(200)
        expect(bodyText(res)).not.toContain(TASK_MARKER)
      })
    })

    it('returns 404 when the instance does not exist, whatever the caller may see', async () => {
      for (const token of [readerToken, allReaderToken]) {
        const res = await readAs(token, MISSING_ID, { includeItems: 'true' }).expect(404)
        expect(res.body.metadata.responseStatusInfo.errMsg).toContain('Task instance not found')
      }
    })

    it.each(BAD_IDS)('rejects the id %j with 400', async (id) => {
      await readInstance(encodeURIComponent(id)).expect(400)
    })

    it.each<[string, Query]>([
      ['includeItems', { includeItems: 'maybe' }],
      ['includeHistory', { includeHistory: 'maybe' }],
      ['includeItems in the wrong case', { includeItems: 'TRUE' }],
    ])('rejects an invalid %s value with 400, with or without the permissions', async (_label, query) => {
      const w = await seedWorld()

      // validation comes before the permission check, so nobody gets a silent "nothing included" for a malformed flag
      await readAs(readerToken, w.instance, query).expect(400)
      await readAs(allReaderToken, w.instance, query).expect(400)
    })
  })

  describe('update', () => {
    it('reschedules without touching the original due date', async () => {
      const w = await seedWorld()

      const res = await api().patch(url(w.instance)).send({ dueDate: '2026-03-14T09:00:00Z' }).expect(200)

      expect(res.body.data[0]).toMatchObject({
        id: w.instance,
        dueDate: '2026-03-14T09:00:00.000Z',
        originalDueDate: '2026-03-10T09:00:00.000Z',
        updatedBy: ACTOR_ID,
      })
      expect(res.body.metadata.responseCrudInfo.updatedRowsCount).toBe(1)
    })

    it('reassigns without touching the original assignee', async () => {
      const w = await seedWorld()
      const other = await seedMember(2)

      const res = await api().patch(url(w.instance)).send({ assignedTo: other }).expect(200)
      expect(res.body.data[0]).toMatchObject({ assignedTo: other, originalAssignedTo: w.caller })
    })

    it('sets and clears the notes, leaving the other fields alone', async () => {
      const w = await seedWorld()

      const set = await api().patch(url(w.instance)).send({ notes: 'NEEDS A LADDER' }).expect(200)
      expect(set.body.data[0]).toMatchObject({
        notes: 'NEEDS A LADDER',
        dueDate: '2026-03-10T09:00:00.000Z',
        assignedTo: w.caller,
      })

      const cleared = await api().patch(url(w.instance)).send({ notes: '' }).expect(200)
      expect(cleared.body.data[0].notes).toEqual('')
    })

    it('changes several fields at once', async () => {
      const w = await seedWorld()
      const other = await seedMember(2)

      const res = await api()
        .patch(url(w.instance))
        .send({ dueDate: '2026-03-20T09:00:00Z', assignedTo: other, notes: 'MOVED' })
        .expect(200)

      expect(res.body.data[0]).toMatchObject({
        dueDate: '2026-03-20T09:00:00.000Z',
        assignedTo: other,
        notes: 'MOVED',
      })
    })

    it('cannot change the task, the status or the original values, whatever else is in the body', async () => {
      const w = await seedWorld()
      const other = await seedMember(2)
      const otherTask = await seedTask(other, 'Other task')

      const res = await api()
        .patch(url(w.instance))
        .send({
          notes: 'Only this',
          taskId: otherTask,
          status: 'completed',
          completedBy: other,
          originalDueDate: '2026-05-05T09:00:00Z',
          originalAssignedTo: other,
        })
        .expect(400)

      expect(res.body.data).toEqual([])
      expect(res.body.metadata.responseStatusInfo.errMsg).toContain(
        'Unrecognized keys: "taskId", "originalDueDate", "originalAssignedTo"',
      )
    })

    it('returns 409 and changes nothing when the new assignee does not exist', async () => {
      const w = await seedWorld()

      await api().patch(url(w.instance)).send({ assignedTo: MISSING_ID, notes: 'x' }).expect(409)

      const res = await readInstance(w.instance).expect(200)
      expect(res.body.data[0]).toMatchObject({ assignedTo: w.caller, notes: '' })
    })

    it('does not write an audit row for an update that changes nothing', async () => {
      const { task } = await seedWorld()
      const INSERT = await api()
        .post(base)
        .send({ taskId: task, dueDate: '2026-04-01T09:00:00Z', status: 'pending' })
        .expect(200)
      const id = INSERT.body.data[0].id

      await api().patch(url(id)).send({ dueDate: '2026-04-01T09:00:00Z' }).expect(200) // same value

      expect(await readAuditRows('task_instances', id)).toEqual([{ action: 'INSERT', changedBy: ACTOR_ID }])
    })

    it('records the caller in the audit trail', async () => {
      const { task } = await seedWorld()
      const INSERT = await api()
        .post(base)
        .send({ taskId: task, dueDate: '2026-04-01T09:00:00Z', status: 'pending' })
        .expect(200)
      const id = INSERT.body.data[0].id

      await api().patch(url(id)).send({ notes: 'Changed' }).expect(200)

      expect(await readAuditRows('task_instances', id)).toEqual([
        { action: 'INSERT', changedBy: ACTOR_ID },
        { action: 'UPDATE', changedBy: ACTOR_ID },
      ])
    })

    it.each<[string, Json]>([
      ['an empty body', {}],
      ['a body with only unknown fields', { badField1: 'completed', badField2: '1' }],
      ['a due date without a time', { dueDate: '2026-03-14' }],
      ['a due date that is not a date', { dueDate: 'tomorrow' }],
      ['a malformed assignee', { assignedTo: 'abc' }],
      ['numeric notes', { notes: 123 }],
    ])('rejects %s with 400', async (_label, body) => {
      const w = await seedWorld()
      await api().patch(url(w.instance)).send(body).expect(400)
    })

    it('returns 404 when the instance does not exist', async () => {
      const res = await api().patch(url(MISSING_ID)).send({ notes: 'x' }).expect(404)
      expect(res.body.metadata.responseStatusInfo.errMsg).toContain('Task instance not found')
    })

    it.each(BAD_IDS)('rejects the id %j with 400', async (id) => {
      await api()
        .patch(url(encodeURIComponent(id)))
        .send({ notes: 'x' })
        .expect(400)
    })
  })

  describe('complete', () => {
    it('completes an instance without a checklist as the caller', async () => {
      const w = await seedWorld()

      const res = await api().patch(actionUrl(w.instance, 'complete')).expect(200)

      expect(res.body.data[0]).toMatchObject({ id: w.instance, status: 'completed', completedBy: w.caller })
      expect(res.body.data[0].completedAt).toEqual(expect.any(String))
      expect(res.body.metadata.responseCrudInfo.updatedRowsCount).toBe(1)
      expect(await instanceRow(w.instance)).toMatchObject({ status: 'completed', completedBy: w.caller })
    })

    it('accepts an empty body or an explicit false for completeAllItems', async () => {
      const w = await seedWorld()
      const sibling = await seedInstance(w.task, w.caller, '2026-03-17T09:00:00Z')

      await api().patch(actionUrl(w.instance, 'complete')).send({}).expect(200)
      await api().patch(actionUrl(sibling, 'complete')).send({ completeAllItems: false }).expect(200)
    })

    it('uses completedBy supplied by the client', async () => {
      const w = await seedWorld()
      const other = await seedMember(2)

      const res = await api().patch(actionUrl(w.instance, 'complete')).send({ completedBy: other }).expect(200)
      expect(res.body.data[0]).toMatchObject({ status: 'completed', completedBy: other })
      expect((await instanceRow(w.instance)).completedBy).toBe(other)
    })

    it('uses completedAt supplied by the client', async () => {
      const w = await seedWorld()
      const completedAt = '2026-03-05T12:34:56.000Z'

      const res = await api().patch(actionUrl(w.instance, 'complete')).send({ completedAt }).expect(200)

      expect(res.body.data[0].completedAt).toBe(completedAt)
      expect(new Date((await instanceRow(w.instance)).completedAt).toISOString()).toBe(completedAt)
    })

    it('returns 400 and changes nothing while items are still pending', async () => {
      const w = await seedWorld(['A', 'B'])

      await api().patch(actionUrl(w.instance, 'complete')).expect(400)

      expect((await instanceRow(w.instance)).status).toBe('pending')
      expect((await itemRows(w.instance)).map((i) => i.isCompleted)).toEqual([false, false])
    })

    it('ticks every pending item and completes the instance with completeAllItems', async () => {
      const w = await seedWorld(['A', 'B', 'C'])

      await api().patch(actionUrl(w.instance, 'complete')).send({ completeAllItems: true }).expect(200)

      expect(await instanceRow(w.instance)).toMatchObject({ status: 'completed', completedBy: w.caller })
      expect(await itemRows(w.instance)).toEqual([
        { isCompleted: true, completedBy: w.caller },
        { isCompleted: true, completedBy: w.caller },
        { isCompleted: true, completedBy: w.caller },
      ])
    })

    it('keeps the completer of items that were already ticked', async () => {
      const w = await seedWorld(['A', 'B', 'C'])
      const other = await seedMember(2)
      await queryTestDatabase(
        `UPDATE task_instance_items SET is_completed = true, completed_by = $2, completed_at = now() WHERE id = $1`,
        [only(w.items, 0).id, other],
      )

      await api().patch(actionUrl(w.instance, 'complete')).send({ completeAllItems: true }).expect(200)

      expect((await itemRows(w.instance)).map((i) => i.completedBy)).toEqual([other, w.caller, w.caller])
    })

    it('completes when every item was already ticked, without the flag', async () => {
      const w = await seedWorld(['A', 'B'])
      await queryTestDatabase(
        `UPDATE task_instance_items SET is_completed = true, completed_by = $2, completed_at = now()
         WHERE task_instance_id = $1`,
        [w.instance, w.caller],
      )

      await api().patch(actionUrl(w.instance, 'complete')).expect(200)
      expect((await instanceRow(w.instance)).status).toBe('completed')
    })

    it('can complete a skipped instance', async () => {
      const w = await seedWorld()
      await forceStatus(w.instance, 'skipped')

      const res = await api().patch(actionUrl(w.instance, 'complete')).expect(200)
      expect(res.body.data[0]).toMatchObject({ status: 'completed', completedBy: w.caller })
    })

    it('is idempotent: completing twice keeps the first completion and writes no extra audit row', async () => {
      const w = await seedWorld()

      const first = await api().patch(actionUrl(w.instance, 'complete')).expect(200)
      const second = await api().patch(actionUrl(w.instance, 'complete')).expect(200)

      expect(second.body.data[0].completedAt).toBe(first.body.data[0].completedAt)
      expect(await readAuditRows('task_instances', w.instance)).toEqual([
        { action: 'INSERT', changedBy: '' }, // seeded by the test, so no actor
        { action: 'UPDATE', changedBy: ACTOR_ID },
      ])
    })

    it('rejects a non-boolean completeAllItems with 400', async () => {
      const w = await seedWorld()
      await api().patch(actionUrl(w.instance, 'complete')).send({ completeAllItems: 'yes' }).expect(400)
      expect((await instanceRow(w.instance)).status).toBe('pending')
    })

    it('fails and changes nothing when no member matches the caller', async () => {
      const w = await seedWorld([], { callerEmail: 'someone-else@example.test' })

      const res = await api().patch(actionUrl(w.instance, 'complete'))

      expect(res.status).toBeGreaterThanOrEqual(400)
      expect(res.status).toBeLessThan(500)
      expect((await instanceRow(w.instance)).status).toBe('pending')
    })

    it('returns 404 when the instance does not exist', async () => {
      await seedMember(1, CALLER_EMAIL)

      const res = await api().patch(actionUrl(MISSING_ID, 'complete')).expect(404)
      expect(res.body.metadata.responseStatusInfo.errMsg).toContain('Task instance not found')
    })

    it.each(BAD_IDS)('rejects the id %j with 400', async (id) => {
      await seedMember(1, CALLER_EMAIL)
      await api()
        .patch(actionUrl(encodeURIComponent(id), 'complete'))
        .expect(400)
    })
  })

  describe('skip', () => {
    it('skips a pending instance and clears any completion', async () => {
      const w = await seedWorld()

      const res = await api().patch(actionUrl(w.instance, 'skip')).expect(200)

      expect(res.body.data[0]).toMatchObject({
        id: w.instance,
        status: 'skipped',
        completedBy: '',
        completedAt: '',
      })
      expect(res.body.metadata.responseCrudInfo.updatedRowsCount).toBe(1)
      expect((await instanceRow(w.instance)).status).toBe('skipped')
    })

    it('skips an instance whose items are still pending', async () => {
      const w = await seedWorld(['A', 'B'])

      await api().patch(actionUrl(w.instance, 'skip')).expect(200)
      expect((await itemRows(w.instance)).map((i) => i.isCompleted)).toEqual([false, false])
    })

    it('turns a completed instance into a skipped one and clears who completed it', async () => {
      const w = await seedWorld()
      await forceCompleted(w)

      const res = await api().patch(actionUrl(w.instance, 'skip')).expect(200)
      expect(res.body.data[0]).toMatchObject({ status: 'skipped', completedBy: '', completedAt: '' })
    })

    it('is idempotent: skipping twice changes nothing the second time', async () => {
      const { task } = await seedWorld()
      const INSERT = await api()
        .post(base)
        .send({ taskId: task, dueDate: '2026-04-01T09:00:00Z', status: 'pending' })
        .expect(200)
      const id = INSERT.body.data[0].id

      await api().patch(actionUrl(id, 'skip')).expect(200)
      await api().patch(actionUrl(id, 'skip')).expect(200)

      expect(await readAuditRows('task_instances', id)).toEqual([
        { action: 'INSERT', changedBy: ACTOR_ID },
        { action: 'UPDATE', changedBy: ACTOR_ID },
      ])
    })

    it('returns 404 when the instance does not exist', async () => {
      await api().patch(actionUrl(MISSING_ID, 'skip')).expect(404)
    })

    it.each(BAD_IDS)('rejects the id %j with 400', async (id) => {
      await api()
        .patch(actionUrl(encodeURIComponent(id), 'skip'))
        .expect(400)
    })
  })

  describe('reopen', () => {
    it('reopens a completed instance and clears who completed it, keeping its items ticked', async () => {
      const w = await seedWorld(['A', 'B'])
      await forceCompleted(w)

      const res = await api().patch(actionUrl(w.instance, 'reopen')).expect(200)

      expect(res.body.data[0]).toMatchObject({ status: 'pending', completedBy: '', completedAt: '' })
      expect(res.body.metadata.responseCrudInfo.updatedRowsCount).toBe(1)
      expect(await instanceRow(w.instance)).toEqual({ status: 'pending', completedBy: '', completedAt: '' })
      expect((await itemRows(w.instance)).map((i) => i.isCompleted)).toEqual([true, true])
    })

    it('reopens a skipped instance', async () => {
      const w = await seedWorld()
      await forceStatus(w.instance, 'skipped')

      const res = await api().patch(actionUrl(w.instance, 'reopen')).expect(200)
      expect(res.body.data[0].status).toBe('pending')
    })

    it('can complete the instance again after reopening it', async () => {
      const w = await seedWorld()
      await forceCompleted(w)

      await api().patch(actionUrl(w.instance, 'reopen')).expect(200)
      await api().patch(actionUrl(w.instance, 'complete')).expect(200)
      expect((await instanceRow(w.instance)).status).toBe('completed')
    })

    it('is idempotent: reopening a pending instance changes nothing', async () => {
      const { task } = await seedWorld()
      const INSERT = await api()
        .post(base)
        .send({ taskId: task, dueDate: '2026-04-01T09:00:00Z', status: 'pending' })
        .expect(200)
      const id = INSERT.body.data[0].id

      const res = await api().patch(actionUrl(id, 'reopen')).expect(200)

      expect(res.body.data[0].status).toBe('pending')
      expect(await readAuditRows('task_instances', id)).toEqual([{ action: 'INSERT', changedBy: ACTOR_ID }])
    })

    it('returns 404 when the instance does not exist', async () => {
      await api().patch(actionUrl(MISSING_ID, 'reopen')).expect(404)
    })

    it.each(BAD_IDS)('rejects the id %j with 400', async (id) => {
      await api()
        .patch(actionUrl(encodeURIComponent(id), 'reopen'))
        .expect(400)
    })
  })

  describe('delete', () => {
    it('deletes an instance together with its checklist, and it is gone afterwards', async () => {
      const w = await seedWorld(['A', 'B', 'C'])

      const res = await api().delete(url(w.instance)).expect(200)
      expect(res.body.data).toEqual([])
      expect(res.body.metadata.responseCrudInfo.deletedRowsCount).toBe(1)

      expect(await itemsOfInstance(w.instance)).toBe(0)
      await readInstance(w.instance).expect(404)
      expect((await readInstances().expect(200)).body.data).toEqual([])
      await api().delete(url(w.instance)).expect(404) // second delete
    })

    it('leaves the other instances of the task, and their items, alone', async () => {
      const w = await seedWorld(['A', 'B'])
      const sibling = await seedInstance(w.task, w.caller, '2026-03-17T09:00:00Z')
      for (const it of w.items) {
        await seedInstanceItem({
          taskId: w.task,
          instanceId: sibling,
          taskItemId: it.taskItemId,
          title: it.title,
          position: it.position,
        })
      }

      await api().delete(url(w.instance)).expect(200)

      expect(await itemsOfInstance(sibling)).toBe(2)
      await readInstance(sibling).expect(200)
    })

    it('attributes the deletion of the instance and its items to the caller', async () => {
      const w = await seedWorld(['A', 'B', 'C'])

      await api().delete(url(w.instance)).expect(200)

      expect(await readAuditRows('task_instances', w.instance)).toEqual([
        { action: 'INSERT', changedBy: '' },
        { action: 'DELETE', changedBy: ACTOR_ID },
      ])
      expect(
        await count(
          `SELECT count(*)::int AS n FROM audit_logs
           WHERE table_name = 'task_instance_items' AND action = 'DELETE' AND changed_by = $1`,
          [Number(ACTOR_ID)],
        ),
      ).toBe(3)
    })

    it('returns 409 and keeps the instance and its items once notification logs refer to it', async () => {
      const w = await seedWorld(['A', 'B'])
      await seedLog({ type: 'manual', taskId: w.task, instanceId: w.instance, recipientId: w.caller })

      await api().delete(url(w.instance)).expect(409)

      await readInstance(w.instance).expect(200)
      expect(await itemsOfInstance(w.instance)).toBe(2) // the cascade was rolled back too
    })

    it('returns 404 when the instance does not exist', async () => {
      const res = await api().delete(url(MISSING_ID)).expect(404)
      expect(res.body.metadata.responseStatusInfo.errMsg).toContain('Task instance not found')
    })

    it.each(BAD_IDS)('rejects the id %j with 400', async (id) => {
      await api()
        .delete(url(encodeURIComponent(id)))
        .expect(400)
    })
  })

  describe('manual reminders (notify)', () => {
    it('sends a reminder to the assignee and records it as a manual log', async () => {
      const w = await seedWorld()

      const res = await api().post(actionUrl(w.instance, 'notify')).expect(200)
      expect(res.body.data).toEqual([])

      expect(outbox.sent[0]?.recipients.to).toEqual([CALLER_EMAIL])
      expect(outbox.sent[0]?.subject).toContain('CLEAN WINDOWS')
      expect(await logRows(w.instance)).toMatchObject([
        { type: 'manual', status: 'sent', recipientId: w.caller, configId: null, attempts: 1, errorDetails: null },
      ])

      expect(await logRows(w.instance)).toEqual([
        {
          type: 'manual',
          status: 'sent',
          recipientId: w.caller,
          configId: null,
          attempts: 1,
          errorDetails: null,
          providerResponse: 'accepted',
        },
      ])
    })

    it('sends to the member given in recipientMemberId instead', async () => {
      const w = await seedWorld()
      const other = await seedMember(2)

      await api().post(actionUrl(w.instance, 'notify')).send({ recipientMemberId: other }).expect(200)

      expect(outbox.sent).toHaveLength(1)
      expect(outbox.sent[0]?.recipients.to).toEqual(['member2@example.test'])
      expect((await logRows(w.instance))[0]).toMatchObject({ recipientId: other })
    })

    it('returns 400 and sends nothing when the recipient does not exist', async () => {
      const w = await seedWorld()

      await api().post(actionUrl(w.instance, 'notify')).send({ recipientMemberId: MISSING_ID }).expect(400)

      expect(outbox.sent).toHaveLength(0)
      expect(await logRows(w.instance)).toEqual([])
    })

    it.each<[string, (w: World) => Promise<unknown>]>([
      ['completed', forceCompleted],
      ['skipped', (w) => forceStatus(w.instance, 'skipped')],
    ])('returns 409 and sends nothing for a %s instance', async (_label, prepare) => {
      const w = await seedWorld()
      await prepare(w)

      await api().post(actionUrl(w.instance, 'notify')).expect(409)

      expect(outbox.sent).toHaveLength(0)
      expect(await logRows(w.instance)).toEqual([])
    })

    it('returns 429 for a second reminder to the same person within ten minutes', async () => {
      const w = await seedWorld()

      await api().post(actionUrl(w.instance, 'notify')).expect(200)
      await api().post(actionUrl(w.instance, 'notify')).expect(429)

      expect(outbox.sent).toHaveLength(1)
      expect(await logRows(w.instance)).toHaveLength(1)
    })

    it('does not throttle a reminder to someone else, or for another instance', async () => {
      const w = await seedWorld()
      const other = await seedMember(2)
      const otherInstance = await seedInstance(w.task, w.caller, '2026-03-17T09:00:00Z')

      await api().post(actionUrl(w.instance, 'notify')).expect(200)
      await api().post(actionUrl(w.instance, 'notify')).send({ recipientMemberId: other }).expect(200)
      await api().post(actionUrl(otherInstance, 'notify')).expect(200)

      expect(outbox.sent).toHaveLength(3)
    })

    it('returns 502, records the failure and hides the provider details when sending fails', async () => {
      const w = await seedWorld()
      outbox.status = 500
      outbox.body = 'secret-provider-detail'

      const res = await api().post(actionUrl(w.instance, 'notify')).expect(502)

      expect(JSON.stringify(res.body)).not.toContain('secret-provider-detail')
      expect(await logRows(w.instance)).toMatchObject([
        {
          type: 'manual',
          status: 'failed',
          recipientId: w.caller,
          attempts: 1,
          errorDetails: expect.stringContaining('500'),
          providerResponse: expect.stringContaining('secret-provider-detail'),
        },
      ])
    })

    it('allows an immediate retry after a failed send', async () => {
      const w = await seedWorld()
      outbox.status = 500
      await api().post(actionUrl(w.instance, 'notify')).expect(502)

      outbox.status = 200
      await api().post(actionUrl(w.instance, 'notify')).expect(200)

      expect((await logRows(w.instance)).map((l) => l.status)).toEqual(['failed', 'sent'])
    })

    it.each<[string, Json]>([
      ['a malformed recipient', { recipientMemberId: 'abc' }],
      ['a numeric recipient', { recipientMemberId: 5 }],
      ['a zero recipient', { recipientMemberId: '0' }],
    ])('rejects %s with 400', async (_label, body) => {
      const w = await seedWorld()

      await api().post(actionUrl(w.instance, 'notify')).send(body).expect(400)
      expect(outbox.sent).toHaveLength(0)
    })

    it('returns 404 when the instance does not exist', async () => {
      const res = await api().post(actionUrl(MISSING_ID, 'notify')).expect(404)
      expect(res.body.metadata.responseStatusInfo.errMsg).toContain('Task instance not found')
      expect(outbox.sent).toHaveLength(0)
    })

    it.each(BAD_IDS)('rejects the id %j with 400', async (id) => {
      await api()
        .post(actionUrl(encodeURIComponent(id), 'notify'))
        .expect(400)
    })
  })

  describe('authentication', () => {
    it('rejects a missing token with 401 and sets WWW-Authenticate', async () => {
      await request(app)
        .get(base)
        .expect(401)
        .expect('WWW-Authenticate', /Bearer/)
      await request(app).post(base).send({ taskId: '1', dueDate: DUE }).expect(401)
      await request(app).get(url('1')).expect(401)
      await request(app).patch(url('1')).send({ notes: 'x' }).expect(401)
      await request(app).delete(url('1')).expect(401)
      for (const name of ['complete', 'skip', 'reopen', 'notify'] as const) {
        await request(app).patch(actionUrl('1', name)).expect(401)
      }
    })

    it('rejects a token the auth service refuses with 401', async () => {
      await authenticated(app, testAuthTokens.invalid).get(base).expect(401)
    })

    it('rejects a token issued for another platform with 403', async () => {
      await authenticated(app, testAuthTokens.wrongPlatform).get(base).expect(403)
    })

    it('fails closed with 503 when the auth service errors', async () => {
      await authenticated(app, testAuthTokens.authDown).get(base).expect(503)
    })
  })

  describe('authorization', () => {
    const routes: readonly {
      method: 'get' | 'post' | 'patch' | 'delete'
      url: string
      action: Action
      body?: Json
    }[] = [
      { method: 'post', url: base, action: 'CREATE', body: { taskId: '1', dueDate: DUE } },
      { method: 'get', url: base, action: 'READ' },
      { method: 'get', url: url('1'), action: 'READ' },
      { method: 'patch', url: url('1'), action: 'UPDATE', body: { notes: 'x' } },
      { method: 'delete', url: url('1'), action: 'DELETE' },
      { method: 'patch', url: actionUrl('1', 'complete'), action: 'COMPLETE' },
      { method: 'patch', url: actionUrl('1', 'skip'), action: 'SKIP' },
      { method: 'patch', url: actionUrl('1', 'reopen'), action: 'REOPEN' },
      { method: 'post', url: actionUrl('1', 'notify'), action: 'NOTIFY' },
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
      await seedMember(1, CALLER_EMAIL) // so that "complete" gets past the caller lookup to a plain 404

      const onlyThis = await call(method, url, tokenWithPermissionNames(PERMISSIONS[action]), body)
      expect(onlyThis.status).not.toBe(401)
      expect(onlyThis.status).not.toBe(403)

      const other = action === 'READ' ? PERMISSIONS.UPDATE : PERMISSIONS.READ
      const wrong = await call(method, url, tokenWithPermissionNames(other), body)
      expect(wrong.status).toBe(403)
    })
  })
})
