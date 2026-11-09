import type { Express } from 'express'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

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
import { seedInstance, seedInstanceItem, seedMember, seedTask, seedTaskItem } from './support/seed'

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

// "Future" and "past" are relative to the real clock, because the service decides with new Date().
// The task window starts on 2026-01-01 and has no end.
const PAST = '2026-01-15T09:00:00Z'
const FUTURE_A = '2099-01-01T09:00:00Z'
const FUTURE_B = '2099-02-01T09:00:00Z'
const FUTURE_C = '2099-03-01T09:00:00Z'
const FUTURE_D = '2099-04-01T09:00:00Z'

const PERMISSIONS = {
  CREATE: 'TASKSVC_TASK_ITEM_CREATE',
  READ: 'TASKSVC_TASK_ITEM_READ',
  UPDATE: 'TASKSVC_TASK_ITEM_UPDATE',
  DELETE: 'TASKSVC_TASK_ITEM_DELETE',
} as const
type Action = keyof typeof PERMISSIONS

type Json = Record<string, unknown>
type Item = { id: string } & Json

const itemsUrl = (taskId: string) => `/api/v1/tasks/${taskId}/items`
const itemUrl = (taskId: string, itemId: string) => `${itemsUrl(taskId)}/${itemId}`

describe('task items HTTP integration', () => {
  let app: Express
  let allToken: string

  beforeAll(async () => {
    stubAuthService()
    allToken = tokenWithPermissionNames(...Object.values(PERMISSIONS))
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

  async function createItem(taskId: string, body: Json): Promise<Item> {
    const res = await api().post(itemsUrl(taskId)).send(body).expect(200)
    return res.body.data[0] as Item
  }

  async function listItems(taskId: string): Promise<Item[]> {
    const res = await api().get(itemsUrl(taskId)).expect(200)
    return res.body.data as Item[]
  }

  const only = <T>(list: T[], index: number): T => {
    const value = list[index]
    if (value === undefined) throw new Error(`No element at index ${index}`)
    return value
  }

  // ---- direct database reads, so assertions don't depend on the API under test ----

  async function count(sql: string, params: unknown[] = []): Promise<number> {
    const [row] = await queryTestDatabase<{ n: number | string | bigint }>(sql, params)
    return Number(row?.n ?? 0)
  }
  const copiesCountWithTitle = (title: string) =>
    count('SELECT count(*)::int AS n FROM task_instance_items WHERE title = $1', [title])
  const itemsOfInstance = (instanceId: string) =>
    count('SELECT count(*)::int AS n FROM task_instance_items WHERE task_instance_id = $1', [instanceId])

  /** Every copy of one template item, keyed by the instance that holds it. */
  async function copiesOf(taskItemId: string) {
    const rows = await queryTestDatabase<{
      task_instance_id: string | number | bigint
      title: string
      position: number
      is_completed: boolean
    }>('SELECT task_instance_id, title, position, is_completed FROM task_instance_items WHERE task_item_id = $1', [
      taskItemId,
    ])
    return Object.fromEntries(
      rows.map((r) => [
        String(r.task_instance_id),
        { title: r.title, position: r.position, isCompleted: r.is_completed },
      ]),
    )
  }
  const holders = (copies: Record<string, unknown>) => Object.keys(copies).sort()
  const sorted = (...ids: string[]) => [...ids].sort()

  const tickCopy = (instanceId: string, taskItemId: string, memberId: string) =>
    queryTestDatabase(
      `UPDATE task_instance_items SET is_completed = true, completed_by = $3, completed_at = now()
       WHERE task_instance_id = $1 AND task_item_id = $2`,
      [instanceId, taskItemId, memberId],
    )

  // ---- fixtures, inserted directly ----

  /** A task with an assignee and no instances. n keeps member names and emails unique. */
  async function seedBase(n = 1) {
    const member = await seedMember(n)
    const task = await seedTask(member, `Task ${n}`)
    return { member, task }
  }

  /**
   * A task whose template items are copied onto five instances:
   *   pastPending, futureA, futureB (pending), futureCompleted (completed), futureSkipped (skipped).
   * Only futureA and futureB are "future and pending", the only ones template edits may touch.
   */
  async function seedSchedule(titles: string[]) {
    const caller = await seedMember(1)
    const task = await seedTask(caller, 'Clean windows')

    const items: { id: string; title: string; position: number }[] = []
    for (const [i, title] of titles.entries()) {
      items.push({ id: await seedTaskItem(task, title, i + 1), title, position: i + 1 })
    }

    const instanceWithCopies = async (dueDate: string) => {
      const instance = await seedInstance(task, caller, dueDate)
      for (const it of items) {
        await seedInstanceItem({
          taskId: task,
          instanceId: instance,
          taskItemId: it.id,
          title: it.title,
          position: it.position,
        })
      }
      return instance
    }

    const pastPending = await instanceWithCopies(PAST)
    const futureA = await instanceWithCopies(FUTURE_A)
    const futureB = await instanceWithCopies(FUTURE_B)

    const futureCompleted = await instanceWithCopies(FUTURE_C)
    await queryTestDatabase(
      `UPDATE task_instance_items SET is_completed = true, completed_by = $2, completed_at = now()
       WHERE task_instance_id = $1`,
      [futureCompleted, caller],
    )
    await queryTestDatabase(
      `UPDATE task_instances SET status = 'completed', completed_by = $2, completed_at = now() WHERE id = $1`,
      [futureCompleted, caller],
    )

    const futureSkipped = await instanceWithCopies(FUTURE_D)
    await queryTestDatabase(`UPDATE task_instances SET status = 'skipped' WHERE id = $1`, [futureSkipped])

    return { caller, task, items, pastPending, futureA, futureB, futureCompleted, futureSkipped }
  }
  type Schedule = Awaited<ReturnType<typeof seedSchedule>>
  const everyInstance = (s: Schedule) => [s.pastPending, s.futureA, s.futureB, s.futureCompleted, s.futureSkipped]

  // =========================================================================================

  describe('create', () => {
    it('creates an item with every field', async () => {
      const { task } = await seedBase()

      const res = await api()
        .post(itemsUrl(task))
        .send({ title: 'Living room', description: 'All four windows', position: 1, isActive: false })
        .expect(200)

      expect(res.body.data).toHaveLength(1)
      expect(res.body.data[0]).toMatchObject({
        id: expect.any(String),
        taskId: task,
        title: 'Living room',
        description: 'All four windows',
        position: 1,
        isActive: false,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      })
      expect(res.body.metadata.responseCrudInfo.insertedRowsCount).toBe(1)
      expect(await listItems(task)).toHaveLength(1)
    })

    it('defaults to empty description', async () => {
      const { task } = await seedBase()

      const item = await createItem(task, { title: 'Kitchen', position: 1, isActive: true })
      expect(item).toMatchObject({ description: '' })
    })

    it('trims the title and keeps unicode', async () => {
      const { task } = await seedBase()

      const trimmed = await createItem(task, { title: '  Kitchen  ', position: 1, isActive: true })
      expect(trimmed.title).toBe('Kitchen')

      const unicode = await createItem(task, { title: 'Fenêtre du salon 🪟', position: 2, isActive: true })
      expect(unicode.title).toBe('Fenêtre du salon 🪟')
    })

    it('does not accept position 0', async () => {
      const { task } = await seedBase()

      await api().post(itemsUrl(task)).send({ title: 'Kitchen', position: 0, isActive: true }).expect(400)
    })

    it('ignores id, taskId and audit fields sent by the client', async () => {
      const first = await seedBase(1)
      const second = await seedBase(2)

      const res = await api()
        .post(itemsUrl(first.task))
        .send({
          title: 'Kitchen',
          position: 1,
          id: '77',
          taskId: second.task,
          createdBy: 999,
          updatedBy: 999,
          isActive: true,
        })
        .expect(400)

      expect(res.body.data).toEqual([])
      expect(res.body.metadata.responseStatusInfo.errMsg).toContain(
        'Unrecognized keys: "id", "taskId", "createdBy", "updatedBy"',
      )
      expect(await listItems(second.task)).toEqual([])
    })

    it('returns 404 when the task does not exist', async () => {
      const res = await api()
        .post(itemsUrl(MISSING_ID))
        .send({ title: 'Kitchen', position: 1, isActive: true })
        .expect(404)
      expect(res.body.metadata.responseStatusInfo.errMsg).toContain('Task not found')
    })

    it.each<[string, Json]>([
      ['an empty body', {}],
      ['a missing title', { position: 1 }],
      ['a missing position', { title: 'Kitchen' }],
      ['an empty title', { title: '', position: 1 }],
      ['a whitespace title', { title: '   ', position: 1 }],
      ['a numeric title', { title: 5, position: 1 }],
      ['a negative position', { title: 'Kitchen', position: -1 }],
      ['a fractional position', { title: 'Kitchen', position: 1.5 }],
      ['a position given as a string', { title: 'Kitchen', position: '2' }],
      ['a non-boolean isActive', { title: 'Kitchen', position: 1, isActive: 'no' }],
      ['a numeric description', { title: 'Kitchen', position: 1, description: 5 }],
    ])('rejects %s with 400', async (_label, body) => {
      const { task } = await seedBase()

      const res = await api().post(itemsUrl(task)).send(body).expect(400)
      expect(res.body.data).toEqual([])
      expect(await listItems(task)).toEqual([]) // nothing was written
    })

    it('rejects a malformed JSON body with 400', async () => {
      const { task } = await seedBase()
      await api().post(itemsUrl(task)).set('Content-Type', 'application/json').send('{"title": ').expect(400)
    })

    it.each(BAD_IDS)('rejects the task id %j with 400', async (id) => {
      await api()
        .post(itemsUrl(encodeURIComponent(id)))
        .send({ title: 'Kitchen', position: 1 })
        .expect(400)
    })

    describe('position uniqueness per task', () => {
      it('returns 409 for a position already taken, and writes nothing', async () => {
        const s = await seedSchedule(['Existing'])

        await api().post(itemsUrl(s.task)).send({ title: 'Dup', position: 1, isActive: true }).expect(409)

        expect(await listItems(s.task)).toHaveLength(1)
        expect(await copiesCountWithTitle('Dup')).toBe(0) // the copies made for future instances were rolled back
      })

      it('allows the same position on different tasks', async () => {
        const first = await seedBase(1)
        const second = await seedBase(2)

        await createItem(first.task, { title: 'Kitchen', position: 1, isActive: true })
        await createItem(second.task, { title: 'Kitchen', position: 1, isActive: true })
      })
    })

    describe('copies onto existing instances', () => {
      it('adds an active item to future pending instances only', async () => {
        const s = await seedSchedule(['Existing'])

        const item = await createItem(s.task, { title: 'New item', position: 2, isActive: true })

        const copies = await copiesOf(item.id)
        expect(holders(copies)).toEqual(sorted(s.futureA, s.futureB))
        expect(copies[s.futureA]).toEqual({ title: 'New item', position: 2, isCompleted: false })
        // untouched: past, completed and skipped instances keep their checklist as it was
        for (const instance of [s.pastPending, s.futureCompleted, s.futureSkipped]) {
          expect(await itemsOfInstance(instance)).toBe(1)
        }
      })

      it('does not copy an inactive item', async () => {
        const s = await seedSchedule(['Existing'])

        const item = await createItem(s.task, { title: 'Retired already', position: 2, isActive: false })
        expect(await copiesOf(item.id)).toEqual({})
      })

      it('does not touch the instances of another task', async () => {
        const s = await seedSchedule(['Existing'])
        const otherTask = await seedTask(s.caller, 'Other task')
        const otherInstance = await seedInstance(otherTask, s.caller, FUTURE_A)

        await createItem(s.task, { title: 'New item', position: 2, isActive: true })
        expect(await itemsOfInstance(otherInstance)).toBe(0)
      })
    })
  })

  describe('read', () => {
    it('returns an empty list for a task without items', async () => {
      const { task } = await seedBase()

      const res = await api().get(itemsUrl(task)).expect(200)
      expect(res.body.data).toEqual([])
    })

    it('returns the items ordered by position', async () => {
      const { task } = await seedBase()
      for (const [title, position] of [
        ['Third', 5],
        ['First', 1],
        ['Second', 3],
      ] as const) {
        await createItem(task, { title, position, isActive: true })
      }

      expect((await listItems(task)).map((i) => i.title)).toEqual(['First', 'Second', 'Third'])
    })

    it('includes inactive items', async () => {
      const { task } = await seedBase()
      await createItem(task, { title: 'Active', position: 1, isActive: true })
      await createItem(task, { title: 'Retired', position: 2, isActive: false })

      expect((await listItems(task)).map((i) => [i.title, i.isActive])).toEqual([
        ['Active', true],
        ['Retired', false],
      ])
    })

    it('returns only the items of the requested task', async () => {
      const first = await seedBase(1)
      const second = await seedBase(2)
      await createItem(first.task, { title: 'Mine', position: 1, isActive: true })
      await createItem(second.task, { title: 'Theirs', position: 1, isActive: true })

      expect((await listItems(first.task)).map((i) => i.title)).toEqual(['Mine'])
    })

    it('maps an item completely', async () => {
      const { task } = await seedBase()
      const INSERT = await createItem(task, {
        title: 'Kitchen',
        description: 'Inside and out',
        position: 2,
        isActive: true,
      })

      expect(await listItems(task)).toEqual([
        expect.objectContaining({
          id: INSERT.id,
          taskId: task,
          title: 'Kitchen',
          description: 'Inside and out',
          position: 2,
          isActive: true,
          createdAt: expect.any(String),
          updatedAt: expect.any(String),
        }),
      ])
    })

    it('returns 404 when the task does not exist', async () => {
      const res = await api().get(itemsUrl(MISSING_ID)).expect(404)
      expect(res.body.metadata.responseStatusInfo.errMsg).toContain('Task not found')
    })

    it.each(BAD_IDS)('rejects the task id %j with 400', async (id) => {
      await api()
        .get(itemsUrl(encodeURIComponent(id)))
        .expect(400)
    })
  })

  describe('update', () => {
    it('changes only the fields that were sent', async () => {
      const { task } = await seedBase()
      const item = await createItem(task, { title: 'Kitchen', description: 'Inside', position: 2, isActive: true })

      const res = await api().patch(itemUrl(task, item.id)).send({ title: 'Kitchen window' }).expect(200)

      expect(res.body.data[0]).toMatchObject({
        id: item.id,
        taskId: task,
        title: 'Kitchen window',
        description: 'Inside',
        position: 2,
        isActive: true,
      })
      expect(res.body.metadata.responseCrudInfo.updatedRowsCount).toBe(1)
    })

    it('changes several fields at once', async () => {
      const { task } = await seedBase()
      const item = await createItem(task, { title: 'Kitchen', position: 1, isActive: true })

      const res = await api()
        .patch(itemUrl(task, item.id))
        .send({ title: 'Bedroom', description: 'Upstairs', position: 4, isActive: false })
        .expect(200)

      expect(res.body.data[0]).toMatchObject({
        title: 'Bedroom',
        description: 'Upstairs',
        position: 4,
        isActive: false,
      })
    })

    it('sets and clears the description', async () => {
      const { task } = await seedBase()
      const item = await createItem(task, { title: 'Kitchen', position: 1, isActive: true })

      const set = await api().patch(itemUrl(task, item.id)).send({ description: 'Inside' }).expect(200)
      expect(set.body.data[0].description).toBe('Inside')

      const cleared = await api().patch(itemUrl(task, item.id)).send({ description: '' }).expect(200)
      expect(cleared.body.data[0].description).toBe('')
    })

    it('trims the title', async () => {
      const { task } = await seedBase()
      const item = await createItem(task, { title: 'Kitchen', position: 1, isActive: true })

      const res = await api().patch(itemUrl(task, item.id)).send({ title: '  Pantry  ' }).expect(200)
      expect(res.body.data[0].title).toBe('Pantry')
    })

    it('cannot move an item to another task', async () => {
      const first = await seedBase(1)
      const second = await seedBase(2)
      const item = await createItem(first.task, { title: 'Kitchen', position: 1, isActive: true })

      const res = await api()
        .patch(itemUrl(first.task, item.id))
        .send({ taskId: second.task, title: 'Renamed' })
        .expect(400)

      expect(res.body.data).toEqual([])
      expect(res.body.metadata.responseStatusInfo.errMsg).toContain('"Unrecognized key: "taskId"')
      expect(await listItems(second.task)).toEqual([])
    })

    it('accepts an update that changes nothing, without an audit row', async () => {
      const { task } = await seedBase()
      const item = await createItem(task, { title: 'Kitchen', position: 1, isActive: true })

      await api().patch(itemUrl(task, item.id)).send({ title: 'Kitchen', position: 1 }).expect(200)

      expect(await readAuditRows('task_items', item.id)).toEqual([{ action: 'INSERT', changedBy: ACTOR_ID }])
    })

    it('records the caller in the audit trail', async () => {
      const { task } = await seedBase()
      const item = await createItem(task, { title: 'Kitchen', position: 1, isActive: true })

      await api().patch(itemUrl(task, item.id)).send({ title: 'Pantry' }).expect(200)

      expect(await readAuditRows('task_items', item.id)).toEqual([
        { action: 'INSERT', changedBy: ACTOR_ID },
        { action: 'UPDATE', changedBy: ACTOR_ID },
      ])
    })

    it('returns 409 and changes nothing when the new position is taken', async () => {
      const { task } = await seedBase()
      await createItem(task, { title: 'First', position: 1, isActive: true })
      const second = await createItem(task, { title: 'Second', position: 2, isActive: true })

      await api().patch(itemUrl(task, second.id)).send({ title: 'Renamed', position: 1 }).expect(409)

      expect((await listItems(task)).map((i) => [i.title, i.position])).toEqual([
        ['First', 1],
        ['Second', 2],
      ])
    })

    it.each<[string, Json]>([
      ['an empty body', {}],
      ['a body with only unknown fields', { taskId: '1', createdBy: 1 }],
      ['an empty title', { title: '' }],
      ['a whitespace title', { title: '   ' }],
      ['a numeric title', { title: 5 }],
      ['a negative position', { position: -1 }],
      ['a fractional position', { position: 1.5 }],
      ['a position given as a string', { position: '2' }],
      ['a non-boolean isActive', { isActive: 'no' }],
      ['a numeric description', { description: 5 }],
    ])('rejects %s with 400', async (_label, body) => {
      const { task } = await seedBase()
      const item = await createItem(task, { title: 'Kitchen', position: 1, isActive: true })

      await api().patch(itemUrl(task, item.id)).send(body).expect(400)
      expect((await listItems(task))[0]).toMatchObject({ title: 'Kitchen', position: 1, isActive: true })
    })

    it('does not touch an item through the wrong task', async () => {
      const first = await seedBase(1)
      const second = await seedBase(2)
      const item = await createItem(first.task, { title: 'Kitchen', position: 1, isActive: true })

      const res = await api().patch(itemUrl(second.task, item.id)).send({ title: 'Hijack' }).expect(404)
      expect(res.body.metadata.responseStatusInfo.errMsg).toContain('Task item not found')
      expect((await listItems(first.task))[0]).toMatchObject({ title: 'Kitchen' })
    })

    it('returns 404 for an item or task that does not exist', async () => {
      const { task } = await seedBase()
      const item = await createItem(task, { title: 'Kitchen', position: 1, isActive: true })

      await api().patch(itemUrl(task, MISSING_ID)).send({ title: 'x' }).expect(404)
      await api().patch(itemUrl(MISSING_ID, item.id)).send({ title: 'x' }).expect(404)
    })

    it.each(BAD_IDS)('rejects the id %j with 400', async (id) => {
      const { task } = await seedBase()
      const item = await createItem(task, { title: 'Kitchen', position: 1, isActive: true })

      await api()
        .patch(itemUrl(task, encodeURIComponent(id)))
        .send({ title: 'x' })
        .expect(400)
      await api()
        .patch(itemUrl(encodeURIComponent(id), item.id))
        .send({ title: 'x' })
        .expect(400)
    })
  })

  describe('update: changes reach future pending instances only', () => {
    it('retiring an item removes untouched copies from future pending instances', async () => {
      const s = await seedSchedule(['A', 'B'])
      const itemA = only(s.items, 0)
      const itemB = only(s.items, 1)
      await tickCopy(s.futureA, itemA.id, s.caller) // already done on futureA, so it must stay

      await api().patch(itemUrl(s.task, itemA.id)).send({ isActive: false }).expect(200)

      // futureB lost the copy. The past, completed and skipped instances, and the ticked copy, are history.
      expect(holders(await copiesOf(itemA.id))).toEqual(
        sorted(s.pastPending, s.futureA, s.futureCompleted, s.futureSkipped),
      )
      expect(holders(await copiesOf(itemB.id))).toEqual(sorted(...everyInstance(s))) // other items are untouched
    })

    it('reactivating an item adds it back to future pending instances without duplicating', async () => {
      const s = await seedSchedule(['A', 'B'])
      const itemA = only(s.items, 0)
      await tickCopy(s.futureA, itemA.id, s.caller)

      await api().patch(itemUrl(s.task, itemA.id)).send({ isActive: false }).expect(200)
      await api().patch(itemUrl(s.task, itemA.id)).send({ isActive: true }).expect(200)

      const copies = await copiesOf(itemA.id)
      expect(holders(copies)).toEqual(sorted(...everyInstance(s)))
      expect(copies[s.futureA]?.isCompleted).toBe(true) // the ticked copy was kept, not replaced
      expect(copies[s.futureB]?.isCompleted).toBe(false) // the new copy starts unticked
    })

    it('renaming an item updates untouched future pending copies and leaves history alone', async () => {
      const s = await seedSchedule(['A', 'B'])
      const itemA = only(s.items, 0)
      await tickCopy(s.futureA, itemA.id, s.caller)

      await api().patch(itemUrl(s.task, itemA.id)).send({ title: 'A renamed' }).expect(200)

      const copies = await copiesOf(itemA.id)
      expect(copies[s.futureB]?.title).toBe('A renamed')
      for (const instance of [s.futureA, s.pastPending, s.futureCompleted, s.futureSkipped]) {
        expect(copies[instance]?.title).toBe('A') // ticked, past, completed and skipped keep the old snapshot
      }
    })

    it('moving an item updates the position of untouched future pending copies', async () => {
      const s = await seedSchedule(['A', 'B'])
      const itemA = only(s.items, 0)

      await api().patch(itemUrl(s.task, itemA.id)).send({ position: 5 }).expect(200)

      const copies = await copiesOf(itemA.id)
      expect(copies[s.futureA]?.position).toBe(5)
      expect(copies[s.futureB]?.position).toBe(5)
      expect(copies[s.pastPending]?.position).toBe(1)
      expect(copies[s.futureCompleted]?.position).toBe(1)
    })

    it('renaming and moving together updates both on the copies', async () => {
      const s = await seedSchedule(['A'])
      const itemA = only(s.items, 0)

      await api().patch(itemUrl(s.task, itemA.id)).send({ title: 'A2', position: 3 }).expect(200)

      expect((await copiesOf(itemA.id))[s.futureB]).toEqual({ title: 'A2', position: 3, isCompleted: false })
    })

    it('changing only the description does not touch the copies', async () => {
      const s = await seedSchedule(['A'])
      const itemA = only(s.items, 0)

      await api().patch(itemUrl(s.task, itemA.id)).send({ description: 'More detail' }).expect(200)

      const copies = await copiesOf(itemA.id)
      expect(Object.values(copies).every((c) => c.title === 'A' && c.position === 1)).toBe(true)
    })

    it('editing a retired item does not bring it back onto instances', async () => {
      const s = await seedSchedule(['A', 'B'])
      const itemA = only(s.items, 0)
      await api().patch(itemUrl(s.task, itemA.id)).send({ isActive: false }).expect(200)
      const before = holders(await copiesOf(itemA.id))

      await api().patch(itemUrl(s.task, itemA.id)).send({ title: 'Renamed while retired' }).expect(200)

      expect(holders(await copiesOf(itemA.id))).toEqual(before)
    })

    it('rolls the copies back when the new position is taken', async () => {
      const s = await seedSchedule(['A', 'B'])
      const itemA = only(s.items, 0)

      await api().patch(itemUrl(s.task, itemA.id)).send({ title: 'A renamed', position: 2 }).expect(409)

      const copies = await copiesOf(itemA.id)
      expect(copies[s.futureB]).toEqual({ title: 'A', position: 1, isCompleted: false })
    })
  })

  describe('delete', () => {
    it('deletes an item that was never used, and it is gone afterwards', async () => {
      const { task } = await seedBase()
      const item = await createItem(task, { title: 'Kitchen', position: 1, isActive: true })

      const res = await api().delete(itemUrl(task, item.id)).expect(200)
      expect(res.body.data).toEqual([])
      expect(res.body.metadata.responseCrudInfo.deletedRowsCount).toBe(1)

      expect(await listItems(task)).toEqual([])
      await api().delete(itemUrl(task, item.id)).expect(404) // second delete
    })

    it('removes the copies on future pending instances when nothing else used the item', async () => {
      const caller = await seedMember(1)
      const task = await seedTask(caller, 'Clean windows')
      const item = await seedTaskItem(task, 'A', 1)
      const futureA = await seedInstance(task, caller, FUTURE_A)
      const futureB = await seedInstance(task, caller, FUTURE_B)
      for (const instanceId of [futureA, futureB]) {
        await seedInstanceItem({ taskId: task, instanceId, taskItemId: item, title: 'A', position: 1 })
      }

      await api().delete(itemUrl(task, item)).expect(200)

      expect(await copiesOf(item)).toEqual({})
      expect(await itemsOfInstance(futureA)).toBe(0) // the instances themselves remain
      expect(await count('SELECT count(*)::int AS n FROM task_instances WHERE task_id = $1', [task])).toBe(2)
    })

    it('returns 409 and changes nothing once past, completed or skipped instances used the item', async () => {
      const s = await seedSchedule(['A', 'B'])
      const itemA = only(s.items, 0)

      await api().delete(itemUrl(s.task, itemA.id)).expect(409)

      expect(await listItems(s.task)).toHaveLength(2)
      // the removal of the future copies was rolled back together with the failed delete
      expect(holders(await copiesOf(itemA.id))).toEqual(sorted(...everyInstance(s)))

      // the supported way to retire it
      await api().patch(itemUrl(s.task, itemA.id)).send({ isActive: false }).expect(200)
    })

    it('deletes only the requested item', async () => {
      const { task } = await seedBase()
      await createItem(task, { title: 'First', position: 1, isActive: true })
      const middle = await createItem(task, { title: 'Second', position: 2, isActive: true })
      await createItem(task, { title: 'Third', position: 3, isActive: true })

      await api().delete(itemUrl(task, middle.id)).expect(200)

      expect((await listItems(task)).map((i) => [i.title, i.position])).toEqual([
        ['First', 1],
        ['Third', 3],
      ])
    })

    it('records the caller in the audit trail', async () => {
      const { task } = await seedBase()
      const item = await createItem(task, { title: 'Kitchen', position: 1, isActive: true })

      await api().delete(itemUrl(task, item.id)).expect(200)

      expect(await readAuditRows('task_items', item.id)).toEqual([
        { action: 'INSERT', changedBy: ACTOR_ID },
        { action: 'DELETE', changedBy: ACTOR_ID },
      ])
    })

    it('does not delete an item through the wrong task', async () => {
      const first = await seedBase(1)
      const second = await seedBase(2)
      const item = await createItem(first.task, { title: 'Kitchen', position: 1, isActive: true })

      const res = await api().delete(itemUrl(second.task, item.id)).expect(404)
      expect(res.body.metadata.responseStatusInfo.errMsg).toContain('Task item not found')
      expect(await listItems(first.task)).toHaveLength(1)
    })

    it('returns 404 for an item or task that does not exist', async () => {
      const { task } = await seedBase()
      const item = await createItem(task, { title: 'Kitchen', position: 1, isActive: true })

      await api().delete(itemUrl(task, MISSING_ID)).expect(404)
      await api().delete(itemUrl(MISSING_ID, item.id)).expect(404)
      expect(await listItems(task)).toHaveLength(1)
    })

    it.each(BAD_IDS)('rejects the id %j with 400', async (id) => {
      const { task } = await seedBase()
      const item = await createItem(task, { title: 'Kitchen', position: 1, isActive: true })

      await api()
        .delete(itemUrl(task, encodeURIComponent(id)))
        .expect(400)
      await api()
        .delete(itemUrl(encodeURIComponent(id), item.id))
        .expect(400)
    })
  })

  describe('authentication', () => {
    it('rejects a missing token with 401 and sets WWW-Authenticate', async () => {
      await request(app)
        .get(itemsUrl('1'))
        .expect(401)
        .expect('WWW-Authenticate', /Bearer/)
      await request(app).post(itemsUrl('1')).send({ title: 'x', position: 1 }).expect(401)
      await request(app).patch(itemUrl('1', '1')).send({ title: 'x' }).expect(401)
      await request(app).delete(itemUrl('1', '1')).expect(401)
    })

    it('rejects a token the auth service refuses with 401', async () => {
      await authenticated(app, testAuthTokens.invalid).get(itemsUrl('1')).expect(401)
    })

    it('rejects a token issued for another platform with 403', async () => {
      await authenticated(app, testAuthTokens.wrongPlatform).get(itemsUrl('1')).expect(403)
    })

    it('fails closed with 503 when the auth service errors', async () => {
      await authenticated(app, testAuthTokens.authDown).get(itemsUrl('1')).expect(503)
    })
  })

  describe('authorization', () => {
    const routes: readonly {
      method: 'get' | 'post' | 'patch' | 'delete'
      url: string
      action: Action
      body?: Json
    }[] = [
      { method: 'post', url: itemsUrl('1'), action: 'CREATE', body: { title: 'x', position: 1 } },
      { method: 'get', url: itemsUrl('1'), action: 'READ' },
      { method: 'patch', url: itemUrl('1', '1'), action: 'UPDATE', body: { title: 'x' } },
      { method: 'delete', url: itemUrl('1', '1'), action: 'DELETE' },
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

    it('rejects a user whose permissions belong to another resource', async () => {
      await authenticated(app, testAuthTokens.member).get(itemsUrl('1')).expect(403) // every member permission
      const lookalike = tokenWithPermissionNames(
        'TASKSVC_TASK_READ',
        'TASKSVC_TASK_INSTANCE_ITEM_READ',
        'TASKSVC_TASK_INSTANCE_ITEM_UPDATE',
      )
      await authenticated(app, lookalike).get(itemsUrl('1')).expect(403)
    })

    it('lets a read-only user read but change nothing', async () => {
      const { task } = await seedBase()
      const item = await createItem(task, { title: 'Kitchen', position: 1, isActive: true })
      const readOnly = tokenWithPermissionNames(PERMISSIONS.READ)

      await authenticated(app, readOnly).get(itemsUrl(task)).expect(200)
      await authenticated(app, readOnly)
        .post(itemsUrl(task))
        .send({ title: 'Pantry', position: 2, isActive: true })
        .expect(403)
      await authenticated(app, readOnly).patch(itemUrl(task, item.id)).send({ title: 'Pantry' }).expect(403)
      await authenticated(app, readOnly).delete(itemUrl(task, item.id)).expect(403)

      expect((await listItems(task)).map((i) => i.title)).toEqual(['Kitchen'])
    })

    it('lets an update-only user edit items but not list, create or delete them', async () => {
      const { task } = await seedBase()
      const item = await createItem(task, { title: 'Kitchen', position: 1, isActive: true })
      const updateOnly = tokenWithPermissionNames(PERMISSIONS.UPDATE)

      await authenticated(app, updateOnly).patch(itemUrl(task, item.id)).send({ title: 'Pantry' }).expect(200)
      await authenticated(app, updateOnly).get(itemsUrl(task)).expect(403)
      await authenticated(app, updateOnly)
        .post(itemsUrl(task))
        .send({ title: 'x', description: 'y', position: 2, isActive: true })
        .expect(403)
      await authenticated(app, updateOnly).delete(itemUrl(task, item.id)).expect(403)
    })

    it('does not create anything when the permission check fails', async () => {
      const { task } = await seedBase()
      await authenticated(app, tokenWithPermissionNames(PERMISSIONS.READ))
        .post(itemsUrl(task))
        .send({ title: 'Forbidden', position: 1 })
        .expect(403)

      expect(await listItems(task)).toEqual([])
    })
  })
})
