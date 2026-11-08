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
const CALLER_EMAIL = 'member-admin@example.test' // the stubbed caller; the member with this email is "the caller"
const MISSING_ID = '999999'
const BAD_IDS = ['abc', '0', '-1', '01', '1.5', '9223372036854775808']

const PERMISSIONS = {
  READ: 'TASKSVC_TASK_INSTANCE_ITEM_READ',
  UPDATE: 'TASKSVC_TASK_INSTANCE_ITEM_UPDATE',
  COMPLETE: 'TASKSVC_TASK_INSTANCE_ITEM_COMPLETE',
  REOPEN: 'TASKSVC_TASK_INSTANCE_ITEM_REOPEN',
} as const

type Json = Record<string, unknown>
type Item = { id: string } & Json

const itemsUrl = (instanceId: string) => `/api/v1/task-instances/${instanceId}/items`
const itemUrl = (instanceId: string, itemId: string) => `${itemsUrl(instanceId)}/${itemId}`
const completeUrl = (instanceId: string, itemId: string) => `${itemUrl(instanceId, itemId)}/complete`
const reopenUrl = (instanceId: string, itemId: string) => `${itemUrl(instanceId, itemId)}/reopen`

describe('task instance items HTTP integration', () => {
  let app: Express
  let allToken: string // read and update
  let membersCache: { clear(): void }

  beforeAll(async () => {
    stubAuthService()
    allToken = tokenWithPermissionNames(PERMISSIONS.READ, PERMISSIONS.UPDATE, PERMISSIONS.COMPLETE, PERMISSIONS.REOPEN)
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
  })

  const api = () => authenticated(app, allToken)
  const tick = (instanceId: string, itemId: string) => api().patch(completeUrl(instanceId, itemId))
  const untick = (instanceId: string, itemId: string) => api().patch(reopenUrl(instanceId, itemId))

  const listItems = async (instanceId: string) => {
    const res = await api().get(itemsUrl(instanceId)).expect(200)
    return res.body.data as Item[]
  }

  async function itemOf(instanceId: string, itemId: string): Promise<Item> {
    const found = (await listItems(instanceId)).find((i) => i.id === itemId)
    if (!found) throw new Error(`Item ${itemId} not found in instance ${instanceId}`)
    return found
  }

  async function instanceState(instanceId: string) {
    const [row] = await queryTestDatabase<{
      status: string
      completed_by: string | number | bigint | null
      completed_at: Date | string | null
    }>('SELECT status, completed_by, completed_at FROM task_instances WHERE id = $1', [instanceId])
    if (!row) throw new Error(`Instance ${instanceId} not found`)
    return {
      status: row.status,
      completedBy: row.completed_by === null ? null : String(row.completed_by),
      completedAt: row.completed_at,
    }
  }

  /**
   * A task with one instance and a checklist, inserted directly. The caller (member-admin@example.test)
   * is the assignee, so completing items resolves to that member.
   */
  async function seedChecklist(
    titles: string[] = ['Living room', 'Kitchen', 'Bedroom'],
    opts: { positions?: number[]; callerEmail?: string } = {},
  ) {
    const caller = await seedMember(1, opts.callerEmail ?? CALLER_EMAIL)
    const task = await seedTask(caller, 'Clean windows')
    const instance = await seedInstance(task, caller)

    const items: { id: string; title: string; position: number; taskItemId: string }[] = []
    for (const [i, title] of titles.entries()) {
      const position = opts.positions?.[i] ?? i + 1
      const taskItemId = await seedTaskItem(task, title, position)
      const id = await seedInstanceItem({ taskId: task, instanceId: instance, taskItemId, title, position })
      items.push({ id, title, position, taskItemId })
    }
    return { caller, task, instance, items }
  }
  type Fixture = Awaited<ReturnType<typeof seedChecklist>>

  /** A second occurrence of the same task, with its own copy of the checklist. */
  async function seedSecondInstance(f: Fixture, dueDate = '2026-03-17T09:00:00Z') {
    const instance = await seedInstance(f.task, f.caller, dueDate)
    const items: { id: string; title: string }[] = []
    for (const it of f.items) {
      const id = await seedInstanceItem({
        taskId: f.task,
        instanceId: instance,
        taskItemId: it.taskItemId,
        title: it.title,
        position: it.position,
      })
      items.push({ id, title: it.title })
    }
    return { instance, items }
  }

  const only = <T>(list: T[], index: number): T => {
    const value = list[index]
    if (value === undefined) throw new Error(`No element at index ${index}`)
    return value
  }

  describe('read', () => {
    it('returns the checklist ordered by position', async () => {
      const f = await seedChecklist(['A', 'B', 'C'], { positions: [3, 1, 2] })

      const items = await listItems(f.instance)
      expect(items.map((i) => i.title)).toEqual(['B', 'C', 'A'])
    })

    it('maps an unticked item completely', async () => {
      const f = await seedChecklist(['Living room'])
      const item = only(f.items, 0)

      const items = await listItems(f.instance)
      expect(items).toHaveLength(1)
      expect(items[0]).toMatchObject({
        id: item.id,
        taskInstanceId: f.instance,
        taskItemId: item.taskItemId,
        title: 'Living room',
        position: 1,
        isCompleted: false,
        notes: '',
        completedBy: '',
        completedAt: '',
      })
    })

    it('returns an empty list for an instance without a checklist', async () => {
      const caller = await seedMember(1, CALLER_EMAIL)
      const task = await seedTask(caller)
      const instance = await seedInstance(task, caller)

      const res = await api().get(itemsUrl(instance)).expect(200)
      expect(res.body.data).toEqual([])
    })

    it('returns only the items of the requested instance', async () => {
      const f = await seedChecklist(['A', 'B'])
      const second = await seedSecondInstance(f)

      expect((await listItems(f.instance)).map((i) => i.id)).toEqual(f.items.map((i) => i.id))
      expect((await listItems(second.instance)).map((i) => i.id)).toEqual(second.items.map((i) => i.id))
    })

    it('shows who ticked an item and when', async () => {
      const f = await seedChecklist(['A', 'B'])
      const first = only(f.items, 0)
      await tick(f.instance, first.id).expect(200)

      const item = await itemOf(f.instance, first.id)
      expect(item).toMatchObject({ isCompleted: true, completedBy: f.caller })
      expect(Number.isNaN(Date.parse(String(item.completedAt)))).toBe(false)
    })

    it('returns 404 when the instance does not exist', async () => {
      const res = await api().get(itemsUrl(MISSING_ID)).expect(404)
      expect(res.body.metadata.responseStatusInfo.errMsg).toContain('Task instance not found')
    })

    it.each(BAD_IDS)('rejects the instance id %j with 400', async (id) => {
      await api()
        .get(itemsUrl(encodeURIComponent(id)))
        .expect(400)
    })
  })

  describe('complete', () => {
    it('ticks an item as the caller and leaves the instance pending while items remain', async () => {
      const f = await seedChecklist(['A', 'B', 'C'])
      const first = only(f.items, 0)

      const res = await tick(f.instance, first.id).expect(200)

      expect(res.body.data).toHaveLength(1)
      expect(res.body.data[0]).toMatchObject({ id: first.id, isCompleted: true, completedBy: f.caller })
      expect(res.body.metadata.responseCrudInfo.updatedRowsCount).toBe(1)
      expect((await instanceState(f.instance)).status).toBe('pending')
    })

    it('uses the member that matches the caller, whatever the client sends', async () => {
      const f = await seedChecklist(['A', 'B'])
      const other = await seedMember(2) // another member, not the caller
      const first = only(f.items, 0)

      const res = await tick(f.instance, first.id).send({ completedBy: other, isCompleted: false }).expect(200)
      expect(res.body.data[0]).toMatchObject({ isCompleted: true, completedBy: f.caller })
    })

    it('completes the instance when the last item is ticked, in any order', async () => {
      const f = await seedChecklist(['A', 'B', 'C'])
      const [a, b, c] = f.items.map((i) => i.id)

      const first = await tick(f.instance, c!).expect(200)
      const second = await tick(f.instance, a!).expect(200)
      expect(first.body.metadata.responseCrudInfo.updatedRowsCount).toBe(1)
      expect(second.body.metadata.responseCrudInfo.updatedRowsCount).toBe(1)
      expect((await instanceState(f.instance)).status).toBe('pending')

      const last = await tick(f.instance, b!).expect(200)
      expect(last.body.metadata.responseCrudInfo.updatedRowsCount).toBe(2) // the item and the instance

      const state = await instanceState(f.instance)
      expect(state).toMatchObject({ status: 'completed', completedBy: f.caller })
      expect(state.completedAt).not.toBeNull()
    })

    it('completes an instance with a single item on the first tick', async () => {
      const f = await seedChecklist(['Only item'])

      const res = await tick(f.instance, only(f.items, 0).id).expect(200)
      expect(res.body.metadata.responseCrudInfo.updatedRowsCount).toBe(2)
      expect((await instanceState(f.instance)).status).toBe('completed')
    })

    it('does not change the other instance of the same task', async () => {
      const f = await seedChecklist(['A'])
      const second = await seedSecondInstance(f)

      await tick(f.instance, only(f.items, 0).id).expect(200)

      expect((await instanceState(f.instance)).status).toBe('completed')
      expect((await instanceState(second.instance)).status).toBe('pending')
      expect(await listItems(second.instance)).toMatchObject([{ isCompleted: false }])
    })

    it('is idempotent: ticking an item twice changes nothing the second time', async () => {
      const f = await seedChecklist(['A', 'B'])
      const first = only(f.items, 0)

      await tick(f.instance, first.id).expect(200)
      const before = await itemOf(f.instance, first.id)

      const again = await tick(f.instance, first.id).expect(200)
      expect(again.body.data[0]).toMatchObject({ isCompleted: true, completedAt: before.completedAt })

      // seeded by the test (no actor), then ticked once by the API
      expect(await readAuditRows('task_instance_items', first.id)).toEqual([
        { action: 'INSERT', changedBy: '' },
        { action: 'UPDATE', changedBy: ACTOR_ID },
      ])
    })

    it('does not complete the instance twice when the last item is ticked again', async () => {
      const f = await seedChecklist(['A'])
      const only1 = only(f.items, 0)

      await tick(f.instance, only1.id).expect(200)
      const again = await tick(f.instance, only1.id).expect(200)
      expect(again.body.metadata.responseCrudInfo.updatedRowsCount).toBe(1) // nothing else changed

      expect(await readAuditRows('task_instances', f.instance)).toEqual([
        { action: 'INSERT', changedBy: '' },
        { action: 'UPDATE', changedBy: ACTOR_ID },
      ])
    })

    it('does not auto-complete a skipped instance', async () => {
      const f = await seedChecklist(['A'])
      await queryTestDatabase(`UPDATE task_instances SET status = 'skipped' WHERE id = $1`, [f.instance])

      const res = await tick(f.instance, only(f.items, 0).id).expect(200)

      expect(res.body.data[0]).toMatchObject({ isCompleted: true })
      expect(res.body.metadata.responseCrudInfo.updatedRowsCount).toBe(1)
      expect((await instanceState(f.instance)).status).toBe('skipped')
    })

    it('records the caller in the audit trail', async () => {
      const f = await seedChecklist(['A', 'B'])
      const first = only(f.items, 0)

      await tick(f.instance, first.id).expect(200)

      const rows = await readAuditRows('task_instance_items', first.id)
      expect(rows.at(-1)).toEqual({ action: 'UPDATE', changedBy: ACTOR_ID })
    })

    it('fails and changes nothing when no member matches the caller', async () => {
      const f = await seedChecklist(['A'], { callerEmail: 'someone-else@example.test' })

      const res = await tick(f.instance, only(f.items, 0).id)

      expect(res.status).toBeGreaterThanOrEqual(400)
      expect(res.status).toBeLessThan(500)
      expect(await listItems(f.instance)).toMatchObject([{ isCompleted: false }])
      expect((await instanceState(f.instance)).status).toBe('pending')
    })

    it('returns 404 for an item under the wrong instance, and leaves it unchanged', async () => {
      const f = await seedChecklist(['A', 'B'])
      const second = await seedSecondInstance(f)
      const itemOfSecond = only(second.items, 0)

      const res = await tick(f.instance, itemOfSecond.id).expect(404)
      expect(res.body.metadata.responseStatusInfo.errMsg).toContain('Task instance item not found')
      expect(await listItems(second.instance)).toMatchObject([{ isCompleted: false }, { isCompleted: false }])
    })

    it('returns 404 for an item or instance that does not exist', async () => {
      const f = await seedChecklist(['A'])

      await tick(f.instance, MISSING_ID).expect(404)
      await tick(MISSING_ID, only(f.items, 0).id).expect(404)
      await tick(MISSING_ID, MISSING_ID).expect(404)
    })

    it.each(BAD_IDS)('rejects the id %j with 400', async (id) => {
      const f = await seedChecklist(['A'])
      const item = only(f.items, 0)

      await tick(f.instance, encodeURIComponent(id)).expect(400)
      await tick(encodeURIComponent(id), item.id).expect(400)
    })
  })

  describe('reopen', () => {
    it('unticks an item and clears who and when', async () => {
      const f = await seedChecklist(['A', 'B'])
      const first = only(f.items, 0)
      await tick(f.instance, first.id).expect(200)

      const res = await untick(f.instance, first.id).expect(200)

      expect(res.body.data[0]).toMatchObject({
        id: first.id,
        isCompleted: false,
        completedBy: '',
        completedAt: '',
      })
      expect(res.body.metadata.responseCrudInfo.updatedRowsCount).toBe(1)
      expect((await instanceState(f.instance)).status).toBe('pending')
    })

    it('reopens a completed instance when one of its items is unticked', async () => {
      const f = await seedChecklist(['A', 'B', 'C'])
      for (const it of f.items) await tick(f.instance, it.id).expect(200)
      expect((await instanceState(f.instance)).status).toBe('completed')

      const b = only(f.items, 1)
      const res = await untick(f.instance, b.id).expect(200)

      expect(res.body.metadata.responseCrudInfo.updatedRowsCount).toBe(2) // the item and the instance
      expect(await instanceState(f.instance)).toEqual({ status: 'pending', completedBy: null, completedAt: null })

      const items = await listItems(f.instance)
      expect(items.map((i) => i.isCompleted)).toEqual([true, false, true]) // only B was reopened
    })

    it('completes the instance again after the reopened item is ticked once more', async () => {
      const f = await seedChecklist(['A', 'B'])
      for (const it of f.items) await tick(f.instance, it.id).expect(200)
      const second = only(f.items, 1)

      await untick(f.instance, second.id).expect(200)
      const res = await tick(f.instance, second.id).expect(200)

      expect(res.body.metadata.responseCrudInfo.updatedRowsCount).toBe(2)
      expect((await instanceState(f.instance)).status).toBe('completed')
    })

    it('is idempotent: reopening an item that is not ticked changes nothing', async () => {
      const f = await seedChecklist(['A'])
      const item = only(f.items, 0)

      const res = await untick(f.instance, item.id).expect(200)

      expect(res.body.data[0]).toMatchObject({ isCompleted: false, completedBy: '' })
      expect(res.body.metadata.responseCrudInfo.updatedRowsCount).toBe(1)
      expect(await readAuditRows('task_instance_items', item.id)).toEqual([{ action: 'INSERT', changedBy: '' }])
    })

    it('leaves a skipped instance skipped', async () => {
      const f = await seedChecklist(['A', 'B'])
      const first = only(f.items, 0)
      await tick(f.instance, first.id).expect(200)
      await queryTestDatabase(`UPDATE task_instances SET status = 'skipped' WHERE id = $1`, [f.instance])

      const res = await untick(f.instance, first.id).expect(200)

      expect(res.body.metadata.responseCrudInfo.updatedRowsCount).toBe(1)
      expect((await instanceState(f.instance)).status).toBe('skipped')
    })

    it('records the caller in the audit trail', async () => {
      const f = await seedChecklist(['A', 'B'])
      const first = only(f.items, 0)
      await tick(f.instance, first.id).expect(200)
      await untick(f.instance, first.id).expect(200)

      expect(await readAuditRows('task_instance_items', first.id)).toEqual([
        { action: 'INSERT', changedBy: '' },
        { action: 'UPDATE', changedBy: ACTOR_ID },
        { action: 'UPDATE', changedBy: ACTOR_ID },
      ])
    })

    it('returns 404 for an item under the wrong instance, and leaves it ticked', async () => {
      const f = await seedChecklist(['A', 'B'])
      const second = await seedSecondInstance(f)
      const itemOfSecond = only(second.items, 0)
      await tick(second.instance, itemOfSecond.id).expect(200)

      const res = await untick(f.instance, itemOfSecond.id).expect(404)
      expect(res.body.metadata.responseStatusInfo.errMsg).toContain('Task instance item not found')
      expect(await itemOf(second.instance, itemOfSecond.id)).toMatchObject({ isCompleted: true })
    })

    it('returns 404 for an item or instance that does not exist', async () => {
      const f = await seedChecklist(['A'])

      await untick(f.instance, MISSING_ID).expect(404)
      await untick(MISSING_ID, only(f.items, 0).id).expect(404)
    })

    it.each(BAD_IDS)('rejects the id %j with 400', async (id) => {
      const f = await seedChecklist(['A'])
      const item = only(f.items, 0)

      await untick(f.instance, encodeURIComponent(id)).expect(400)
      await untick(encodeURIComponent(id), item.id).expect(400)
    })
  })

  describe('notes', () => {
    it('sets the notes of one item and leaves everything else alone', async () => {
      const f = await seedChecklist(['A', 'B'])
      const [a, b] = f.items

      const res = await api().patch(itemUrl(f.instance, a!.id)).send({ notes: 'Needs a ladder' }).expect(200)

      expect(res.body.data[0]).toMatchObject({ id: a!.id, notes: 'Needs a ladder', isCompleted: false })
      expect(res.body.metadata.responseCrudInfo.updatedRowsCount).toBe(1)
      expect(await itemOf(f.instance, b!.id)).toMatchObject({ notes: '' })
    })

    it('clears the notes with null', async () => {
      const f = await seedChecklist(['A'])
      const item = only(f.items, 0)
      await api().patch(itemUrl(f.instance, item.id)).send({ notes: 'Temporary' }).expect(200)

      const res = await api().patch(itemUrl(f.instance, item.id)).send({ notes: null }).expect(200)
      expect(res.body.data[0].notes).toEqual('')
    })

    it('works on a ticked item of a completed instance without changing either', async () => {
      const f = await seedChecklist(['A'])
      const item = only(f.items, 0)
      await tick(f.instance, item.id).expect(200)
      const before = await instanceState(f.instance)

      const res = await api().patch(itemUrl(f.instance, item.id)).send({ notes: 'Done early' }).expect(200)

      expect(res.body.data[0]).toMatchObject({ notes: 'Done early', isCompleted: true })
      expect(await instanceState(f.instance)).toEqual(before)
    })

    it('cannot tick or untick an item, whatever else is in the body', async () => {
      const f = await seedChecklist(['A'])
      const item = only(f.items, 0)

      const res = await api()
        .patch(itemUrl(f.instance, item.id))
        .send({ notes: 'Sneaky', isCompleted: true, completedBy: f.caller, title: 'Renamed', position: 9 })
        .expect(200)

      expect(res.body.data[0]).toMatchObject({
        notes: 'Sneaky',
        isCompleted: false,
        completedBy: '',
        title: 'A',
        position: 1,
      })
    })

    it('records the caller in the audit trail', async () => {
      const f = await seedChecklist(['A'])
      const item = only(f.items, 0)

      await api().patch(itemUrl(f.instance, item.id)).send({ notes: 'Note' }).expect(200)

      expect(await readAuditRows('task_instance_items', item.id)).toEqual([
        { action: 'INSERT', changedBy: '' },
        { action: 'UPDATE', changedBy: ACTOR_ID },
      ])
    })

    it.each<[string, Json]>([
      ['an empty body', {}],
      ['a body without notes', { title: 'x' }],
      ['numeric notes', { notes: 123 }],
      ['array notes', { notes: ['a'] }],
      ['boolean notes', { notes: true }],
    ])('rejects %s with 400', async (_label, body) => {
      const f = await seedChecklist(['A'])
      const item = only(f.items, 0)
      await api().patch(itemUrl(f.instance, item.id)).send({ notes: 'Original' }).expect(200)

      await api().patch(itemUrl(f.instance, item.id)).send(body).expect(400)
      expect(await itemOf(f.instance, item.id)).toMatchObject({ notes: 'Original' })
    })

    it('rejects a malformed JSON body with 400', async () => {
      const f = await seedChecklist(['A'])
      await api()
        .patch(itemUrl(f.instance, only(f.items, 0).id))
        .set('Content-Type', 'application/json')
        .send('{"notes": ')
        .expect(400)
    })

    it('returns 404 for an item under the wrong instance, and leaves its notes alone', async () => {
      const f = await seedChecklist(['A'])
      const second = await seedSecondInstance(f)
      const itemOfSecond = only(second.items, 0)

      const res = await api().patch(itemUrl(f.instance, itemOfSecond.id)).send({ notes: 'Hijack' }).expect(404)
      expect(res.body.metadata.responseStatusInfo.errMsg).toContain('Task instance item not found')
      expect(await itemOf(second.instance, itemOfSecond.id)).toMatchObject({ notes: '' })
    })

    it('returns 404 for an item or instance that does not exist', async () => {
      const f = await seedChecklist(['A'])

      await api().patch(itemUrl(f.instance, MISSING_ID)).send({ notes: 'x' }).expect(404)
      await api()
        .patch(itemUrl(MISSING_ID, only(f.items, 0).id))
        .send({ notes: 'x' })
        .expect(404)
    })

    it.each(BAD_IDS)('rejects the id %j with 400', async (id) => {
      const f = await seedChecklist(['A'])
      const item = only(f.items, 0)

      await api()
        .patch(itemUrl(f.instance, encodeURIComponent(id)))
        .send({ notes: 'x' })
        .expect(400)
      await api()
        .patch(itemUrl(encodeURIComponent(id), item.id))
        .send({ notes: 'x' })
        .expect(400)
    })
  })

  describe('authentication', () => {
    it('rejects a missing token with 401 and sets WWW-Authenticate', async () => {
      await request(app)
        .get(itemsUrl('1'))
        .expect(401)
        .expect('WWW-Authenticate', /Bearer/)
      await request(app).patch(itemUrl('1', '1')).send({ notes: 'x' }).expect(401)
      await request(app).patch(completeUrl('1', '1')).expect(401)
      await request(app).patch(reopenUrl('1', '1')).expect(401)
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
      method: 'get' | 'patch'
      url: string
      action: keyof typeof PERMISSIONS
      body?: Json
    }[] = [
      { method: 'get', url: itemsUrl('1'), action: 'READ' },
      { method: 'patch', url: itemUrl('1', '1'), action: 'UPDATE', body: { notes: 'x' } },
      { method: 'patch', url: completeUrl('1', '1'), action: 'COMPLETE' },
      { method: 'patch', url: reopenUrl('1', '1'), action: 'REOPEN' },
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
      await seedMember(1, CALLER_EMAIL) // so that "complete" gets past the caller lookup to a plain 404

      const onlyThis = await call(method, url, tokenWithPermissionNames(PERMISSIONS[action]), body)
      expect(onlyThis.status).not.toBe(401)
      expect(onlyThis.status).not.toBe(403)

      const other = action === 'READ' ? PERMISSIONS.UPDATE : PERMISSIONS.READ
      const wrong = await call(method, url, tokenWithPermissionNames(other), body)
      expect(wrong.status).toBe(403)
    })

    it('rejects a user whose permissions belong to another resource', async () => {
      await authenticated(app, testAuthTokens.member).get(itemsUrl('1')).expect(403)
      const lookalike = tokenWithPermissionNames('TASKSVC_TASK_INSTANCE_READ', 'TASKSVC_TASK_INSTANCE_UPDATE')
      await authenticated(app, lookalike).get(itemsUrl('1')).expect(403)
    })

    it('lets a read-only user read but not tick, untick or annotate', async () => {
      const f = await seedChecklist(['A', 'B'])
      const first = only(f.items, 0)
      const readOnly = tokenWithPermissionNames(PERMISSIONS.READ)

      await authenticated(app, readOnly).get(itemsUrl(f.instance)).expect(200)
      await authenticated(app, readOnly).patch(itemUrl(f.instance, first.id)).send({ notes: 'x' }).expect(403)
      await authenticated(app, readOnly).patch(completeUrl(f.instance, first.id)).expect(403)
      await authenticated(app, readOnly).patch(reopenUrl(f.instance, first.id)).expect(403)

      expect(await itemOf(f.instance, first.id)).toMatchObject({ isCompleted: false, notes: '' })
    })

    it('lets an update-only user change items but not read, tick or untick', async () => {
      const f = await seedChecklist(['A'])
      const first = only(f.items, 0)
      const updateOnly = tokenWithPermissionNames(PERMISSIONS.UPDATE)

      await authenticated(app, updateOnly).get(itemsUrl(f.instance)).expect(403)
      await authenticated(app, updateOnly).patch(itemUrl(f.instance, first.id)).send({ notes: 'x' }).expect(200)
      await authenticated(app, updateOnly).patch(completeUrl(f.instance, first.id)).expect(403)
      await authenticated(app, updateOnly).patch(reopenUrl(f.instance, first.id)).expect(403)
    })

    it('lets an complete-only user complete items but not read, update or untick the list', async () => {
      const f = await seedChecklist(['A'])
      const first = only(f.items, 0)
      const completeOnly = tokenWithPermissionNames(PERMISSIONS.COMPLETE)

      await authenticated(app, completeOnly).get(itemsUrl(f.instance)).expect(403)
      await authenticated(app, completeOnly).patch(itemUrl(f.instance, first.id)).send({ notes: 'x' }).expect(403)
      await authenticated(app, completeOnly).patch(completeUrl(f.instance, first.id)).expect(200)
      await authenticated(app, completeOnly).patch(reopenUrl(f.instance, first.id)).expect(403)
    })

    it('lets an reopen-only user reopen items but not read, update or tick', async () => {
      const f = await seedChecklist(['A'])
      const first = only(f.items, 0)
      const reopenOnly = tokenWithPermissionNames(PERMISSIONS.REOPEN)

      await authenticated(app, reopenOnly).get(itemsUrl(f.instance)).expect(403)
      await authenticated(app, reopenOnly).patch(itemUrl(f.instance, first.id)).send({ notes: 'x' }).expect(403)
      await authenticated(app, reopenOnly).patch(completeUrl(f.instance, first.id)).expect(403)
      await authenticated(app, reopenOnly).patch(reopenUrl(f.instance, first.id)).expect(200)
    })
  })
})
