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
import { outbox, resetOutbox, stubNotificationService } from './support/notification'
import {
  authenticated,
  restoreAuthService,
  stubAuthService,
  testAuthTokens,
  tokenWithPermissionNames,
} from './support/security'
import {
  seedConfig,
  seedInstance,
  seedInstanceItem,
  seedLog,
  seedMember,
  seedScheduledTask,
  seedTask,
  seedTaskItem,
} from './support/seed'

// The job endpoints are protected by basic auth plus a secret header. Defaults are used only when the
// environment does not already define them. Credentials are read back from the app's env in beforeAll.
vi.hoisted(() => {
  process.env.JOBS_BASIC_USER ??= 'scheduler'
  process.env.JOBS_BASIC_PASSWORD ??= 'integration-test-password-1234567890'
  process.env.JOBS_HEADER_VALUE ??= 'integration-test-header-value-1234567890'
})

vi.mock('@/database/drizzle', async () => {
  const { getTestDatabase } = await import('./support/database')
  return {
    db: getTestDatabase(),
    isDbReady: async () => true,
  }
})

// Generating instances and sending several reminders take a moment in PGlite.
vi.setConfig({ testTimeout: 30_000 })

const MIN = 60_000
const HOUR = 3_600_000
const DAY = 86_400_000

// Names the job DTOs use. Change them here if the mappers differ.
const STATUS = {
  name: 'name',
  status: 'status',
  runCount: 'runCount',
  failureCount: 'failureCount',
  lastSuccessAt: 'lastSuccessAt',
  lastError: 'lastError',
} as const

const JOBS = {
  generate: { name: 'generate-instances', gapSeconds: 59 * 60 },
  send: { name: 'send-notifications', gapSeconds: 50 },
} as const

type Json = Record<string, unknown>
type Outcome = { job: string; ran: boolean; result: Json; nextRunAt: string | null }

// ---- time ----
// Reminders are due relative to the real clock, because the endpoints decide with new Date().
const at = (offsetMs: number) => new Date(Date.now() + offsetMs)
const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z')
const inDays = (days: number) => iso(Date.now() + days * DAY)
const plusDays = (isoDate: string, days: number) => iso(Date.parse(isoDate) + days * DAY)
/** Wall-clock time (HH:MM:SS) of an instant in a zone that is a whole number of hours ahead of UTC and has no DST. */
const clock = (instant: Date, offsetHours = 0) =>
  new Date(instant.getTime() + offsetHours * HOUR).toISOString().slice(11, 19)

describe('jobs HTTP integration', () => {
  let workerApp: Express
  let serverApp: Express
  let creds: { user: string; pass: string; headerName: string; headerValue: string }
  let keepDays: number

  beforeAll(async () => {
    stubAuthService()
    stubNotificationService() // after the auth stub, which clears every nock rule first
    await initializeTestDatabase()

    creds = {
      user: process.env.JOBS_BASIC_USER as string,
      pass: process.env.JOBS_BASIC_PASSWORD as string,
      headerName: process.env.JOBS_HEADER_NAME as string,
      headerValue: process.env.JOBS_HEADER_VALUE as string,
    }

    keepDays = process.env.AUDIT_DATA_TO_KEEP_DAYS as unknown as number

    const { createApp } = await import('../src/app')
    workerApp = await createApp(false)
    serverApp = await createApp(true)
  })

  afterAll(async () => {
    restoreAuthService()
    await closeTestDatabase()
  })

  beforeEach(async () => {
    await resetTestDatabase() // empties job_runs too, so every test starts with no job history
    resetOutbox()
  })

  // ---- calling the endpoints ----

  const basic = (user: string, pass: string) => `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`
  const goodHeaders = (): Record<string, string> => ({
    Authorization: basic(creds.user, creds.pass),
    [creds.headerName]: creds.headerValue,
  })
  const job = (path: string, headers: Record<string, string> = goodHeaders()) =>
    request(workerApp).get(`/jobs/v1/${path}`).set(headers)

  /** Makes the job eligible again, as if its minimum gap had passed. */
  const makeDue = (name: string) =>
    queryTestDatabase(`UPDATE job_runs SET next_run_at = now() - interval '1 second' WHERE name = $1`, [name])

  async function run(name: string): Promise<Outcome> {
    await makeDue(name)
    const res = await job(name).expect(200)
    return res.body.data[0] as Outcome
  }
  const runSend = () => run(JOBS.send.name)
  const runGenerate = () => run(JOBS.generate.name)

  // ---- direct database reads, so assertions don't depend on the API under test ----

  async function count(sql: string, params: unknown[] = []): Promise<number> {
    const [row] = await queryTestDatabase<{ n: number | string | bigint }>(sql, params)
    return Number(row?.n ?? 0)
  }
  const countFor = (table: string, taskId: string) =>
    count(`SELECT count(*)::int AS n FROM ${table} WHERE task_id = $1`, [taskId])

  async function jobRow(name: string) {
    const [row] = await queryTestDatabase<{
      status: string
      run_count: number | string | bigint
      failure_count: number | string | bigint
      last_error: string | null
      last_success_at: Date | string | null
      last_duration_ms: number | null
      last_result: Json | null
      last_started_at: Date | string | null
      gap_secs: number | string | null
    }>(
      `SELECT status, run_count, failure_count, last_error, last_success_at, last_duration_ms, last_result,
              last_started_at, extract(epoch FROM (next_run_at - last_started_at)) AS gap_secs
       FROM job_runs WHERE name = $1`,
      [name],
    )
    if (!row) return null
    return {
      status: row.status,
      runCount: Number(row.run_count),
      failureCount: Number(row.failure_count),
      lastError: row.last_error,
      lastSuccessAt: row.last_success_at,
      lastDurationMs: row.last_duration_ms,
      lastResult: row.last_result,
      gapSeconds: row.gap_secs === null ? null : Math.round(Number(row.gap_secs)),
    }
  }

  async function instancesOf(taskId: string) {
    const rows = await queryTestDatabase<{
      id: string | number | bigint
      due_date: Date | string
      status: string
      assigned_to: string | number | bigint
    }>('SELECT id, due_date, status, assigned_to FROM task_instances WHERE task_id = $1 ORDER BY due_date, id', [
      taskId,
    ])
    return rows.map((r) => ({
      id: String(r.id),
      dueDate: new Date(r.due_date),
      status: r.status,
      assignedTo: String(r.assigned_to),
    }))
  }
  const instanceIds = async (taskId: string) => (await instancesOf(taskId)).map((i) => i.id)

  async function logRows() {
    const rows = await queryTestDatabase<{
      id: string | number | bigint
      task_instance_id: string | number | bigint
      notification_config_id: string | number | bigint | null
      notification_type: string
      recipient_member_id: string | number | bigint
      status: string
      attempt_count: number
      error_details: string | null
      message_details: string | null
    }>(
      `SELECT id, task_instance_id, notification_config_id, notification_type, recipient_member_id, status,
              attempt_count, error_details, message_details
       FROM notification_logs ORDER BY id`,
    )
    return rows.map((r) => ({
      id: String(r.id),
      instanceId: String(r.task_instance_id),
      configId: r.notification_config_id === null ? null : String(r.notification_config_id),
      type: r.notification_type,
      recipientId: String(r.recipient_member_id),
      status: r.status,
      attempts: r.attempt_count,
      errorDetails: r.error_details,
      subject: r.message_details,
    }))
  }

  const ageLog = (logId: string, minutes: number) =>
    queryTestDatabase(`UPDATE notification_logs SET sent_at = now() - ($2::int * interval '1 minute') WHERE id = $1`, [
      logId,
      minutes,
    ])

  const setInstanceStatus = (id: string, status: 'completed' | 'skipped', memberId: string) =>
    queryTestDatabase(
      status === 'completed'
        ? `UPDATE task_instances SET status = 'completed', completed_by = $2, completed_at = now() WHERE id = $1`
        : `UPDATE task_instances SET status = 'skipped' WHERE id = $1 AND $2::bigint IS NOT NULL`,
      [id, memberId],
    )

  /** Runs a statement while a table has another name, so the code under test cannot find it. */
  async function withTableMissing<T>(table: string, fn: () => Promise<T>): Promise<T> {
    await queryTestDatabase(`ALTER TABLE ${table} RENAME TO ${table}_hidden`)
    try {
      return await fn()
    } finally {
      await queryTestDatabase(`ALTER TABLE ${table}_hidden RENAME TO ${table}`)
    }
  }

  /** Gives a member a timezone the database would never accept, by switching its validation off for one update. */
  async function breakTimezone(memberId: string) {
    await queryTestDatabase('ALTER TABLE members DISABLE TRIGGER members_validate_timezone')
    try {
      await queryTestDatabase(`UPDATE members SET timezone = 'Nope/Zone' WHERE id = $1`, [memberId])
    } finally {
      await queryTestDatabase('ALTER TABLE members ENABLE TRIGGER members_validate_timezone')
    }
  }

  const only = <T>(list: T[], index: number): T => {
    const value = list[index]
    if (value === undefined) throw new Error(`No element at index ${index}`)
    return value
  }

  /** A task with one instance and one reminder configuration. */
  async function seedReminder(o: { assignee: string; due: Date; lead?: string; sendTime?: string; title?: string }) {
    const task = await seedScheduledTask({ assignedTo: o.assignee, title: o.title ?? 'Clean windows' })
    const instance = await seedInstance(task, o.assignee, o.due.toISOString())
    const config = await seedConfig(task, o.lead ?? '00:00:00', o.sendTime ?? '23:59:59')
    return { task, instance, config }
  }

  // =========================================================================================

  describe('the run gate (both jobs)', () => {
    it.each(Object.values(JOBS))('$name: the first call runs and records the run', async ({ name }) => {
      const res = await job(name).expect(200)

      expect(res.body.data).toHaveLength(1)
      expect(res.body.data[0]).toMatchObject({ job: name, ran: true, nextRunAt: '' })
      expect(res.body.data[0].result).toEqual(expect.any(Object))

      const row = await jobRow(name)
      expect(row).toMatchObject({ status: 'successful', runCount: 1, failureCount: 0, lastError: null })
      expect(row?.lastSuccessAt).not.toBeNull()
      expect(row?.lastDurationMs).toBeGreaterThanOrEqual(0)
      expect(row?.lastResult).toEqual(res.body.data[0].result)
    })

    it.each(Object.values(JOBS))(
      '$name: waits $gapSeconds seconds from the start of a run',
      async ({ name, gapSeconds }) => {
        await job(name).expect(200)

        expect((await jobRow(name))?.gapSeconds).toBe(gapSeconds)
      },
    )

    it.each(Object.values(JOBS))('$name: a call before the gap has passed does not run the job', async ({ name }) => {
      await job(name).expect(200)

      const res = await job(name).expect(200) // skipping is a normal outcome, not an error
      const outcome = res.body.data[0] as Outcome
      expect(outcome).toMatchObject({ job: name, ran: false, result: { reason: 'too_early' } })
      expect(outcome.nextRunAt).toEqual(expect.any(String))
      expect(Date.parse(String(outcome.nextRunAt))).toBeGreaterThan(Date.now())

      expect((await jobRow(name))?.runCount).toBe(1) // not counted as a run
    })

    it.each(Object.values(JOBS))('$name: runs again once the gap has passed', async ({ name }) => {
      await job(name).expect(200)

      const second = await run(name)
      expect(second.ran).toBe(true)
      expect((await jobRow(name))?.runCount).toBe(2)
    })

    it('does not skip a job because the other one just ran', async () => {
      await job(JOBS.send.name).expect(200)

      const res = await job(JOBS.generate.name).expect(200)
      expect(res.body.data[0]).toMatchObject({ job: JOBS.generate.name, ran: true })
    })

    it.each(Object.values(JOBS))('$name: only one of two simultaneous calls runs', async ({ name }) => {
      const [a, b] = await Promise.all([job(name), job(name)])

      expect(a.status).toBe(200)
      expect(b.status).toBe(200)
      const outcomes = [a, b].map((r) => r.body.data[0] as Outcome)
      expect(outcomes.filter((o) => o.ran)).toHaveLength(1)
      expect((await jobRow(name))?.runCount).toBe(1)
    })

    it('reports another run in progress, and does not start a second one', async () => {
      await queryTestDatabase(
        `INSERT INTO job_runs (name, status, last_started_at, next_run_at, run_count)
         VALUES ($1, 'running', now() - interval '1 minute', now() - interval '1 second', 1)`,
        [JOBS.send.name],
      )

      const res = await job(JOBS.send.name).expect(200)

      expect(res.body.data[0]).toMatchObject({ ran: false, result: { reason: 'already_running' } })
      expect(await jobRow(JOBS.send.name)).toMatchObject({ status: 'running', runCount: 1 })
    })

    it('takes over a run that has been "running" for longer than the maximum runtime', async () => {
      await queryTestDatabase(
        `INSERT INTO job_runs (name, status, last_started_at, next_run_at, run_count)
         VALUES ($1, 'running', now() - interval '11 minutes', now() - interval '10 minutes', 1)`,
        [JOBS.send.name],
      )

      const res = await job(JOBS.send.name).expect(200)

      expect(res.body.data[0]).toMatchObject({ ran: true })
      expect(await jobRow(JOBS.send.name)).toMatchObject({ status: 'successful', runCount: 2 })
    })

    it.each([
      [JOBS.send.name, 'notification_logs'],
      [JOBS.generate.name, 'tasks'],
    ])('%s: a failing run returns 500, is recorded, and may be retried straight away', async (name, table) => {
      const failed = await withTableMissing(table, () => job(name))
      expect(failed.status).toBe(500)
      expect(JSON.stringify(failed.body)).not.toContain(table) // the cause stays in the logs

      expect(await jobRow(name)).toMatchObject({ status: 'failed', runCount: 1, failureCount: 1 })
      expect((await jobRow(name))?.lastError).toEqual(expect.any(String))
      expect((await jobRow(name))?.lastSuccessAt).toBeNull()

      // no waiting for the gap after a failure
      const retry = await job(name).expect(200)
      expect(retry.body.data[0]).toMatchObject({ ran: true })
      expect(await jobRow(name)).toMatchObject({ status: 'successful', runCount: 2, failureCount: 1, lastError: null })
    })
  })

  describe('status', () => {
    it('is empty before any job has run', async () => {
      const res = await job('status').expect(200)
      expect(res.body.data).toEqual([])
    })

    it('lists every job that has run, ordered by name', async () => {
      await job(JOBS.send.name).expect(200)
      await job(JOBS.generate.name).expect(200)

      const res = await job('status').expect(200)
      expect(res.body.data.map((j: Json) => j[STATUS.name])).toEqual([JOBS.generate.name, JOBS.send.name])
      expect(res.body.data[0]).toMatchObject({
        [STATUS.status]: 'successful',
        [STATUS.runCount]: 1,
        [STATUS.failureCount]: 0,
        [STATUS.lastError]: '',
      })
      expect(res.body.data[0][STATUS.lastSuccessAt]).toEqual(expect.any(String))
    })

    it('shows the last failure and the failure count', async () => {
      await withTableMissing('notification_logs', () => job(JOBS.send.name))

      const res = await job('status').expect(200)
      expect(res.body.data[0]).toMatchObject({
        [STATUS.name]: JOBS.send.name,
        [STATUS.status]: 'failed',
        [STATUS.failureCount]: 1,
      })
      expect(res.body.data[0][STATUS.lastError]).toEqual(expect.any(String))
      expect(res.body.data[0][STATUS.lastSuccessAt]).toBe('')
    })

    it('does not run, or change, any job', async () => {
      await job(JOBS.send.name).expect(200)
      const before = await jobRow(JOBS.send.name)

      await job('status').expect(200)

      expect(await jobRow(JOBS.send.name)).toEqual(before)
      expect(await jobRow(JOBS.generate.name)).toBeNull()
    })
  })

  // =========================================================================================

  describe('generate-instances', () => {
    it('creates the missing instances of an active task up to the horizon, with the active checklist', async () => {
      const member = await seedMember(1)
      const startDate = inDays(1.5)
      const task = await seedScheduledTask({ assignedTo: member, recurrence: 'weekly', startDate })
      await seedTaskItem(task, 'Living room', 1)
      const retired = await seedTaskItem(task, 'Retired', 2)
      await queryTestDatabase('UPDATE task_items SET is_active = false WHERE id = $1', [retired])

      const outcome = await runGenerate()

      expect(outcome.result).toMatchObject({ tasks: 1, created: 13, failed: 0 })
      const instances = await instancesOf(task)
      expect(instances).toHaveLength(13)
      expect(instances[0]?.dueDate.toISOString()).toBe(new Date(startDate).toISOString())
      expect(instances.every((i) => i.status === 'pending' && i.assignedTo === member)).toBe(true)
      expect(await countFor('task_instance_items', task)).toBe(13) // one active item per instance
    })

    it('attributes everything it creates to the system actor', async () => {
      const member = await seedMember(1)
      const task = await seedScheduledTask({ assignedTo: member, recurrence: 'biweekly', startDate: inDays(1.5) })
      await seedTaskItem(task, 'Living room', 1)

      await runGenerate()

      const first = only(await instanceIds(task), 0)
      expect(await readAuditRows('task_instances', first)).toEqual([{ action: 'INSERT', changedBy: '0' }])
      expect(
        await count(
          `SELECT count(*)::int AS n FROM audit_logs WHERE table_name = 'task_instance_items' AND changed_by = 0`,
        ),
      ).toBe(7)
    })

    it('is idempotent: a second run creates nothing and keeps every instance', async () => {
      const member = await seedMember(1)
      const task = await seedScheduledTask({ assignedTo: member, recurrence: 'weekly', startDate: inDays(1.5) })
      await runGenerate()
      const ids = await instanceIds(task)

      const second = await runGenerate()

      expect(second.result).toMatchObject({ tasks: 1, created: 0, failed: 0 })
      expect(await instanceIds(task)).toEqual(ids)
    })

    it('tops the schedule up again when instances are missing', async () => {
      const member = await seedMember(1)
      const task = await seedScheduledTask({ assignedTo: member, recurrence: 'weekly', startDate: inDays(1.5) })
      await runGenerate()
      const ids = await instanceIds(task)
      await queryTestDatabase('DELETE FROM task_instances WHERE id = ANY($1::bigint[])', [ids.slice(-3)])
      expect(await instanceIds(task)).toHaveLength(10)

      const outcome = await runGenerate()

      expect(outcome.result).toMatchObject({ created: 3 })
      expect(await instanceIds(task)).toHaveLength(13)
    })

    it('does not recreate an occurrence that already exists as history', async () => {
      const member = await seedMember(1)
      const task = await seedScheduledTask({ assignedTo: member, recurrence: 'weekly', startDate: inDays(1.5) })
      await runGenerate()
      const ids = await instanceIds(task)
      await setInstanceStatus(only(ids, 2), 'skipped', member)
      await setInstanceStatus(only(ids, 4), 'completed', member)
      await queryTestDatabase('DELETE FROM task_instances WHERE id = $1', [only(ids, 5)]) // a pending one is missing

      const outcome = await runGenerate()

      expect(outcome.result).toMatchObject({ created: 1 }) // only the deleted pending occurrence
      const after = await instancesOf(task)
      expect(after).toHaveLength(13)
      expect(after.filter((i) => i.status === 'skipped')).toHaveLength(1)
      expect(after.filter((i) => i.status === 'completed')).toHaveLength(1)
    })

    it('handles several tasks in one run', async () => {
      const member = await seedMember(1)
      const startDate = inDays(1.5)
      const first = await seedScheduledTask({ assignedTo: member, recurrence: 'weekly', startDate, title: 'First' })
      const second = await seedScheduledTask({ assignedTo: member, recurrence: 'weekly', startDate, title: 'Second' })

      const outcome = await runGenerate()

      expect(outcome.result).toMatchObject({ tasks: 2, created: 26, failed: 0 })
      expect(await instanceIds(first)).toHaveLength(13)
      expect(await instanceIds(second)).toHaveLength(13)
    })

    it('skips inactive tasks', async () => {
      const member = await seedMember(1)
      const task = await seedScheduledTask({
        assignedTo: member,
        recurrence: 'weekly',
        startDate: inDays(1.5),
        isActive: false,
      })

      const outcome = await runGenerate()

      expect(outcome.result).toMatchObject({ tasks: 0, created: 0 })
      expect(await instanceIds(task)).toEqual([])
    })

    it('skips tasks that have already ended', async () => {
      const member = await seedMember(1)
      const task = await seedScheduledTask({
        assignedTo: member,
        recurrence: 'weekly',
        startDate: '2026-01-01T00:00:00Z',
        endDate: '2026-02-01T00:00:00Z',
      })

      const outcome = await runGenerate()

      expect(outcome.result).toMatchObject({ tasks: 0, created: 0 })
      expect(await instanceIds(task)).toEqual([])
    })

    it('stops at the end date of a task that is still running', async () => {
      const member = await seedMember(1)
      const startDate = inDays(1.5)
      const task = await seedScheduledTask({
        assignedTo: member,
        recurrence: 'daily',
        startDate,
        endDate: plusDays(startDate, 5.04),
      })

      const outcome = await runGenerate()

      expect(outcome.result).toMatchObject({ tasks: 1, created: 6 }) // +0 .. +5 days
      expect(await instanceIds(task)).toHaveLength(6)
    })

    it('gives a one-off task in the past its instance, and leaves one beyond the horizon for later', async () => {
      const member = await seedMember(1)
      const past = await seedScheduledTask({ assignedTo: member, startDate: '2026-01-15T09:00:00Z', title: 'Past' })
      const far = await seedScheduledTask({ assignedTo: member, startDate: inDays(200), title: 'Far' })

      const outcome = await runGenerate()

      expect(outcome.result).toMatchObject({ tasks: 2, created: 1 })
      expect(await instanceIds(past)).toHaveLength(1)
      expect(await instanceIds(far)).toEqual([])
    })

    it('keeps going when one task fails, and reports the failure', async () => {
      const broken = await seedMember(1)
      const healthy = await seedMember(2)
      const startDate = inDays(1.5)
      const brokenTask = await seedScheduledTask({
        assignedTo: broken,
        recurrence: 'weekly',
        startDate,
        title: 'Broken',
      })
      const healthyTask = await seedScheduledTask({
        assignedTo: healthy,
        recurrence: 'weekly',
        startDate,
        title: 'Healthy',
      })
      await breakTimezone(broken)

      const res = await job(JOBS.generate.name).expect(200) // one bad task does not fail the job

      expect(res.body.data[0].result).toMatchObject({ tasks: 2, created: 13, failed: 1 })
      expect(await instanceIds(brokenTask)).toEqual([]) // its own transaction rolled back
      expect(await instanceIds(healthyTask)).toHaveLength(13)
      expect(await jobRow(JOBS.generate.name)).toMatchObject({ status: 'successful', failureCount: 0 })
    })

    it('leaves the result of a run in the job record', async () => {
      const member = await seedMember(1)
      await seedScheduledTask({ assignedTo: member, recurrence: 'biweekly', startDate: inDays(1.5) })

      await runGenerate()

      expect((await jobRow(JOBS.generate.name))?.lastResult).toMatchObject({ tasks: 1, created: 7, failed: 0 })
    })
  })

  // =========================================================================================

  describe('send-notifications', () => {
    describe('when a reminder is sent', () => {
      it('sends a due reminder to the assignee and records it', async () => {
        const member = await seedMember(1)
        const { instance, config } = await seedReminder({
          assignee: member,
          due: at(5 * MIN),
          lead: '00:15:00', // fires 10 minutes ago
        })

        const outcome = await runSend()

        expect(outcome.result).toMatchObject({
          candidates: 1,
          due: 1,
          sent: 1,
          failed: 0,
          skipped: 0,
          cancelled: 0,
          abandoned: 0,
        })
        expect(outbox.sent).toHaveLength(1)
        expect(outbox.sent[0]?.recipients.to).toEqual(['member1@example.test'])
        expect(outbox.sent[0]?.subject).toBe('Reminder: Clean windows')
        expect(await logRows()).toMatchObject([
          {
            instanceId: instance,
            configId: config,
            type: 'automatic',
            recipientId: member,
            status: 'sent',
            attempts: 1,
            errorDetails: null,
            subject: 'Reminder: Clean windows',
          },
        ])
      })

      // Lead times under a day fire exactly at due - lead. The send time is set to 23:59:59 everywhere, so it
      // would change the outcome if it were applied.
      it.each<[string, number, boolean]>([
        ['00:00:00', -5 * MIN, true],
        ['00:00:00', 5 * MIN, false],
        ['00:15:00', 10 * MIN, true],
        ['00:15:00', 30 * MIN, false],
        ['01:00:00', 30 * MIN, true],
        ['01:00:00', 90 * MIN, false],
        ['02:00:00', 60 * MIN, true],
        ['02:00:00', 180 * MIN, false],
      ])('lead time %s, due in %i ms: sent=%s (the send time is ignored)', async (lead, dueOffset, shouldSend) => {
        const member = await seedMember(1)
        await seedReminder({ assignee: member, due: at(dueOffset), lead, sendTime: '23:59:59' })

        const outcome = await runSend()

        expect(outcome.result).toMatchObject({ candidates: 1, due: shouldSend ? 1 : 0, sent: shouldSend ? 1 : 0 })
        expect(outbox.sent).toHaveLength(shouldSend ? 1 : 0)
        expect(await logRows()).toHaveLength(shouldSend ? 1 : 0)
      })

      // Lead times of a day or more fire at the send time, on the day that many days before the due date.
      // The send time is derived from the instant the reminder should fire, so the outcome is fixed.
      it.each<[string, number]>([
        ['1 day', 1],
        ['2 days', 2],
        ['7 days', 7],
      ])('lead time %s fires at the send time on the day %i day(s) before', async (lead, days) => {
        const member = await seedMember(1)
        const firedAgo = at(-HOUR)
        const comingUp = at(HOUR)
        await seedReminder({
          assignee: member,
          due: new Date(firedAgo.getTime() + days * DAY),
          lead,
          sendTime: clock(firedAgo),
          title: 'Fired an hour ago',
        })
        await seedReminder({
          assignee: member,
          due: new Date(comingUp.getTime() + days * DAY),
          lead,
          sendTime: clock(comingUp),
          title: 'Fires in an hour',
        })

        const outcome = await runSend()

        expect(outcome.result).toMatchObject({ candidates: 2, due: 1, sent: 1 })
        expect(outbox.sent.map((m) => m.subject)).toEqual(['Reminder: Fired an hour ago'])
      })

      it("uses the recipient's timezone for the send time", async () => {
        const tokyo = await seedMember(1)
        await queryTestDatabase(`UPDATE members SET timezone = 'Asia/Tokyo' WHERE id = $1`, [tokyo]) // UTC+9, no DST
        const firedAgo = at(-HOUR)
        const comingUp = at(HOUR)
        await seedReminder({
          assignee: tokyo,
          due: new Date(firedAgo.getTime() + DAY),
          lead: '1 day',
          sendTime: clock(firedAgo, 9),
          title: 'Past reminder',
        })
        await seedReminder({
          assignee: tokyo,
          due: new Date(comingUp.getTime() + DAY),
          lead: '1 day',
          sendTime: clock(comingUp, 9),
          title: 'Future reminder',
        })

        await runSend()

        // read as UTC, at least one of the two would come out the other way round
        expect(outbox.sent.map((m) => m.subject)).toEqual(['Reminder: Past reminder'])
      })

      it('sends every configured reminder of one instance', async () => {
        const member = await seedMember(1)
        const { task, instance } = await seedReminder({ assignee: member, due: at(-5 * MIN), lead: '00:15:00' })
        await seedConfig(task, '00:00:00', '23:59:59')

        const outcome = await runSend()

        expect(outcome.result).toMatchObject({ candidates: 2, due: 2, sent: 2 })
        const logs = await logRows()
        expect(logs).toHaveLength(2)
        expect(new Set(logs.map((l) => l.configId)).size).toBe(2)
        expect(logs.every((l) => l.instanceId === instance)).toBe(true)
      })

      it('sends to the assignee of the instance, not of the task', async () => {
        const owner = await seedMember(1)
        const delegate = await seedMember(2)
        const { task, instance } = await seedReminder({ assignee: owner, due: at(-5 * MIN) })
        await queryTestDatabase('UPDATE task_instances SET assigned_to = $2 WHERE id = $1', [instance, delegate])
        expect(task).toBeDefined()

        await runSend()

        expect(outbox.sent.map((m) => m.recipients.to)).toEqual([['member2@example.test']])
        expect((await logRows())[0]?.recipientId).toBe(delegate)
      })

      it('is not blocked by a manual reminder for the same instance', async () => {
        const member = await seedMember(1)
        const { task, instance } = await seedReminder({ assignee: member, due: at(-5 * MIN) })
        await seedLog({ type: 'manual', status: 'sent', taskId: task, instanceId: instance, recipientId: member })

        const outcome = await runSend()

        expect(outcome.result).toMatchObject({ sent: 1 })
        expect((await logRows()).map((l) => l.type)).toEqual(['manual', 'automatic'])
      })

      it('sends many reminders in one run', async () => {
        const member = await seedMember(1)
        const task = await seedScheduledTask({ assignedTo: member })
        const config = await seedConfig(task, '00:00:00', '23:59:59')
        for (let i = 1; i <= 7; i++) await seedInstance(task, member, at(-i * MIN).toISOString())

        const outcome = await runSend()

        expect(outcome.result).toMatchObject({ candidates: 7, due: 7, sent: 7, failed: 0 })
        expect(outbox.sent).toHaveLength(7)
        const logs = await logRows()
        expect(logs.filter((l) => l.status === 'sent' && l.configId === config)).toHaveLength(7)
      })
    })

    describe('when a reminder is not sent', () => {
      it('does not send the same reminder twice', async () => {
        const member = await seedMember(1)
        await seedReminder({ assignee: member, due: at(-5 * MIN) })
        await runSend()

        const second = await runSend()

        expect(second.result).toMatchObject({ candidates: 0, due: 0, sent: 0 })
        expect(outbox.sent).toHaveLength(1)
        expect(await logRows()).toHaveLength(1)
      })

      it.each<[string, number, boolean]>([
        ['20 hours late is still sent', -20 * HOUR, true],
        ['30 hours late is dropped', -30 * HOUR, false],
      ])('catch-up window: a reminder %s', async (_label, dueOffset, shouldSend) => {
        const member = await seedMember(1)
        await seedReminder({ assignee: member, due: at(dueOffset) })

        const outcome = await runSend()

        expect(outcome.result).toMatchObject({ candidates: 1, due: shouldSend ? 1 : 0, sent: shouldSend ? 1 : 0 })
        expect(await logRows()).toHaveLength(shouldSend ? 1 : 0)
      })

      it.each<[string, number]>([
        ['more than two days overdue', -3 * DAY],
        ['more than eight days away', 9 * DAY],
      ])('does not even look at an instance %s', async (_label, dueOffset) => {
        const member = await seedMember(1)
        await seedReminder({ assignee: member, due: at(dueOffset) })

        const outcome = await runSend()

        expect(outcome.result).toMatchObject({ candidates: 0, due: 0, sent: 0 })
      })

      it.each<[string, (ids: { task: string; instance: string; config: string; member: string }) => Promise<unknown>]>([
        ['a completed instance', (x) => setInstanceStatus(x.instance, 'completed', x.member)],
        ['a skipped instance', (x) => setInstanceStatus(x.instance, 'skipped', x.member)],
        [
          'an inactive reminder',
          (x) => queryTestDatabase('UPDATE notification_configs SET is_active = false WHERE id = $1', [x.config]),
        ],
        ['an inactive task', (x) => queryTestDatabase('UPDATE tasks SET is_active = false WHERE id = $1', [x.task])],
      ])('sends nothing for %s', async (_label, prepare) => {
        const member = await seedMember(1)
        const ids = await seedReminder({ assignee: member, due: at(-5 * MIN) })
        await prepare({ ...ids, member })

        const outcome = await runSend()

        expect(outcome.result).toMatchObject({ candidates: 0, sent: 0 })
        expect(outbox.sent).toHaveLength(0)
        expect(await logRows()).toEqual([])
      })
    })

    describe('retries', () => {
      it('records a failed send, waits, and then succeeds on the next attempt', async () => {
        const member = await seedMember(1)
        await seedReminder({ assignee: member, due: at(-5 * MIN) })
        outbox.status = 500
        outbox.body = 'provider exploded'

        const failed = await runSend()
        expect(failed.result).toMatchObject({ due: 1, sent: 0, failed: 1 })
        const [afterFailure] = await logRows()
        expect(afterFailure).toMatchObject({ status: 'failed', attempts: 1 })
        expect(afterFailure?.errorDetails).toEqual(expect.stringContaining('500'))

        // still inside the five minute backoff: not tried again
        outbox.status = 200
        const tooSoon = await runSend()
        expect(tooSoon.result).toMatchObject({ candidates: 1, due: 0, sent: 0 })
        expect(outbox.sent).toHaveLength(0)

        await ageLog(only(await logRows(), 0).id, 6)
        const retried = await runSend()
        expect(retried.result).toMatchObject({ due: 1, sent: 1 })
        expect(await logRows()).toMatchObject([{ status: 'sent', attempts: 2, errorDetails: null }])
      })

      // wait after the Nth failed attempt: 5 minutes, 15 minutes, 1 hour, 4 hours
      it.each<[number, number]>([
        [1, 5],
        [2, 15],
        [3, 60],
        [4, 240],
      ])('after failed attempt %i it waits %i minutes', async (attempts, backoffMinutes) => {
        const member = await seedMember(1)
        const { task, instance, config } = await seedReminder({ assignee: member, due: at(-5 * MIN) })
        const logId = await seedLog({
          type: 'automatic',
          status: 'failed',
          taskId: task,
          instanceId: instance,
          configId: config,
          recipientId: member,
          attemptCount: attempts,
          errorDetails: 'previous error',
        })

        await ageLog(logId, backoffMinutes - 1)
        const early = await runSend()
        expect(early.result).toMatchObject({ candidates: 1, due: 0, sent: 0 })

        await ageLog(logId, backoffMinutes + 1)
        const onTime = await runSend()
        expect(onTime.result).toMatchObject({ due: 1, sent: 1 })
        expect(await logRows()).toMatchObject([{ status: 'sent', attempts: attempts + 1, errorDetails: null }])
      })

      it('gives up after five attempts', async () => {
        const member = await seedMember(1)
        const { task, instance, config } = await seedReminder({ assignee: member, due: at(-5 * MIN) })
        const logId = await seedLog({
          type: 'automatic',
          status: 'failed',
          taskId: task,
          instanceId: instance,
          configId: config,
          recipientId: member,
          attemptCount: 5,
        })
        await ageLog(logId, 600)

        const outcome = await runSend()

        expect(outcome.result).toMatchObject({ candidates: 0, sent: 0 })
        expect(outbox.sent).toHaveLength(0)
        expect(await logRows()).toMatchObject([{ status: 'failed', attempts: 5 }])
      })

      it('records every failure when the provider is down, without stopping the run', async () => {
        const member = await seedMember(1)
        const task = await seedScheduledTask({ assignedTo: member })
        await seedConfig(task, '00:00:00', '23:59:59')
        for (let i = 1; i <= 7; i++) await seedInstance(task, member, at(-i * MIN).toISOString())
        outbox.status = 500

        const res = await job(JOBS.send.name).expect(200) // failed sends do not fail the job

        expect(res.body.data[0].result).toMatchObject({ candidates: 7, due: 7, sent: 0, failed: 7 })
        const logs = await logRows()
        expect(logs).toHaveLength(7)
        expect(logs.every((l) => l.status === 'failed' && l.attempts === 1)).toBe(true)
      })

      it('retries a send that was claimed but never finished, once the claim is stale', async () => {
        const member = await seedMember(1)
        const { task, instance, config } = await seedReminder({ assignee: member, due: at(-5 * MIN) })
        const logId = await seedLog({
          type: 'automatic',
          status: 'pending',
          taskId: task,
          instanceId: instance,
          configId: config,
          recipientId: member,
        })

        await ageLog(logId, 1) // a worker is probably still sending
        expect((await runSend()).result).toMatchObject({ candidates: 1, due: 0, sent: 0 })

        await ageLog(logId, 11) // that worker died
        const outcome = await runSend()
        expect(outcome.result).toMatchObject({ due: 1, sent: 1 })
        expect(await logRows()).toMatchObject([{ status: 'sent', attempts: 2 }])
      })
    })

    describe('housekeeping before each run', () => {
      it('cancels unfinished reminders of an instance that was completed or skipped', async () => {
        const member = await seedMember(1)
        const done = await seedReminder({ assignee: member, due: at(-5 * MIN), title: 'Done' })
        const skipped = await seedReminder({ assignee: member, due: at(-5 * MIN), title: 'Skipped' })
        const failedLog = await seedLog({
          type: 'automatic',
          status: 'failed',
          taskId: done.task,
          instanceId: done.instance,
          configId: done.config,
          recipientId: member,
          attemptCount: 2,
        })
        const pendingLog = await seedLog({
          type: 'automatic',
          status: 'pending',
          taskId: skipped.task,
          instanceId: skipped.instance,
          configId: skipped.config,
          recipientId: member,
        })
        await setInstanceStatus(done.instance, 'completed', member)
        await setInstanceStatus(skipped.instance, 'skipped', member)

        const outcome = await runSend()

        expect(outcome.result).toMatchObject({ cancelled: 2, candidates: 0, sent: 0 })
        const byId = Object.fromEntries((await logRows()).map((l) => [l.id, l.status]))
        expect(byId[failedLog]).toBe('cancelled')
        expect(byId[pendingLog]).toBe('cancelled')
        expect(outbox.sent).toHaveLength(0)
      })

      it('leaves sent reminders and manual reminders alone when an instance is completed', async () => {
        const member = await seedMember(1)
        const { task, instance, config } = await seedReminder({ assignee: member, due: at(-5 * MIN) })
        const sentLog = await seedLog({
          type: 'automatic',
          status: 'sent',
          taskId: task,
          instanceId: instance,
          configId: config,
          recipientId: member,
        })
        const manualLog = await seedLog({
          type: 'manual',
          status: 'failed',
          taskId: task,
          instanceId: instance,
          recipientId: member,
        })
        await setInstanceStatus(instance, 'completed', member)

        const outcome = await runSend()

        expect(outcome.result).toMatchObject({ cancelled: 0 })
        const byId = Object.fromEntries((await logRows()).map((l) => [l.id, l.status]))
        expect(byId[sentLog]).toBe('sent')
        expect(byId[manualLog]).toBe('failed')
      })

      it('marks a claim that is stuck at the attempt limit as failed', async () => {
        const member = await seedMember(1)
        const { task, instance, config } = await seedReminder({ assignee: member, due: at(-5 * MIN) })
        const logId = await seedLog({
          type: 'automatic',
          status: 'pending',
          taskId: task,
          instanceId: instance,
          configId: config,
          recipientId: member,
          attemptCount: 5,
        })
        await ageLog(logId, 11)

        const outcome = await runSend()

        expect(outcome.result).toMatchObject({ abandoned: 1, sent: 0 })
        expect(await logRows()).toMatchObject([
          { status: 'failed', attempts: 5, errorDetails: 'Worker stopped before the send finished' },
        ])
        expect(outbox.sent).toHaveLength(0)
      })
    })

    describe('the message', () => {
      it('escapes the task title in the HTML body and keeps the subject on one line', async () => {
        const member = await seedMember(1)
        await seedReminder({
          assignee: member,
          due: at(-5 * MIN),
          title: '<b>Bold</b> & "quotes"\nsecond line',
        })

        await runSend()

        const message = only(outbox.sent, 0)
        expect(message.subject).toBe('Reminder: <b>Bold</b> & "quotes" second line')
        expect(message.htmlBody).toContain('&lt;b&gt;Bold&lt;/b&gt; &amp; &quot;quotes&quot; second line')
        expect(message.htmlBody).not.toContain('<b>Bold</b>')
        expect(message.textBody).toContain('<b>Bold</b> & "quotes" second line')
      })

      it('sends only to the assignee, with no copies', async () => {
        const member = await seedMember(1)
        await seedReminder({ assignee: member, due: at(-5 * MIN) })

        await runSend()

        expect(only(outbox.sent, 0).recipients.to).toEqual(['member1@example.test'])
      })
    })

    it('leaves the result of a run in the job record', async () => {
      const member = await seedMember(1)
      await seedReminder({ assignee: member, due: at(-5 * MIN) })

      await runSend()

      expect((await jobRow(JOBS.send.name))?.lastResult).toMatchObject({ candidates: 1, due: 1, sent: 1, failed: 0 })
    })
  })

  describe('cleanup', () => {
    beforeAll(() => {
      if (!(keepDays >= 1)) throw new Error(`env.audit.daysToKeep must be at least 1 for these tests, got ${keepDays}`)
    })

    // Margins of two hours on both sides, because the cutoff is computed when the request arrives
    const keepMs = () => keepDays * DAY
    const old = () => at(-(keepMs() + 2 * HOUR)).toISOString() // just outside the retention window
    const recent = () => at(-(keepMs() - 2 * HOUR)).toISOString() // just inside it

    const cleanup = (headers: Record<string, string> = goodHeaders()) => job('cleanup', headers)
    const deletedCount = (res: { body: { metadata: { responseCrudInfo: { deletedRowsCount: number } } } }) =>
      res.body.metadata.responseCrudInfo.deletedRowsCount

    // Synthetic audit rows get their own table name, so the rows the real triggers write never interfere
    const seedAudit = (changedAt: string, action: 'INSERT' | 'UPDATE' | 'DELETE' = 'UPDATE') =>
      queryTestDatabase(
        `INSERT INTO audit_logs (table_name, record_id, action, changed_at) VALUES ('cleanup_test', 1, $1, $2)`,
        [action, changedAt],
      )
    const markedAudit = () => count(`SELECT count(*)::int AS n FROM audit_logs WHERE table_name = 'cleanup_test'`)
    const allLogs = () => count('SELECT count(*)::int AS n FROM notification_logs')

    async function seedLogParent() {
      const member = await seedMember(1)
      const task = await seedScheduledTask({ assignedTo: member })
      const instance = await seedInstance(task, member)
      return { taskId: task, instanceId: instance, recipientId: member }
    }
    type LogParent = Awaited<ReturnType<typeof seedLogParent>>
    const seedLogAt = (
      parent: LogParent,
      sentAt: string,
      status: 'pending' | 'sent' | 'failed' | 'cancelled' = 'sent',
    ) => seedLog({ ...parent, type: 'manual', status, sentAt })

    it('deletes old audit rows and old notification logs, keeps the rest, and reports the total', async () => {
      const parent = await seedLogParent()
      for (let i = 0; i < 3; i++) await seedAudit(old())
      for (let i = 0; i < 2; i++) await seedAudit(recent())
      for (let i = 0; i < 4; i++) await seedLogAt(parent, old())
      await seedLogAt(parent, recent())
      await seedLogAt(parent, at(-MIN).toISOString())

      const res = await cleanup().expect(200)

      expect(res.body.data).toEqual([])
      expect(deletedCount(res)).toBe(3 + 4)
      expect(await markedAudit()).toBe(2)
      expect(await allLogs()).toBe(2)
    })

    it.each(['audit_logs', 'notification_logs'] as const)(
      '%s: keeps a row just inside the retention window and deletes one just outside it',
      async (table) => {
        const parent = await seedLogParent()
        if (table === 'audit_logs') {
          await seedAudit(recent())
          await seedAudit(old())
        } else {
          await seedLogAt(parent, recent())
          await seedLogAt(parent, old())
        }

        const res = await cleanup().expect(200)

        expect(deletedCount(res)).toBe(1)
        const left = await queryTestDatabase<{ t: Date | string }>(
          table === 'audit_logs'
            ? `SELECT changed_at AS t FROM audit_logs WHERE table_name = 'cleanup_test'`
            : 'SELECT sent_at AS t FROM notification_logs',
        )
        expect(left).toHaveLength(1)
        expect(new Date(only(left, 0).t).getTime()).toBeGreaterThan(Date.now() - keepMs()) // the recent one stayed
      },
    )

    it('deletes old rows whatever their action, status or type', async () => {
      const parent = await seedLogParent()
      for (const action of ['INSERT', 'UPDATE', 'DELETE'] as const) await seedAudit(old(), action)
      for (const status of ['pending', 'sent', 'failed', 'cancelled'] as const) {
        await seedLogAt(parent, old(), status)
      }
      const config = await seedConfig(parent.taskId, '1 day')
      await seedLog({ ...parent, type: 'automatic', configId: config, status: 'sent', sentAt: old() })

      const res = await cleanup().expect(200)

      expect(deletedCount(res)).toBe(3 + 5)
      expect(await markedAudit()).toBe(0)
      expect(await allLogs()).toBe(0)
    })

    it('deletes in bulk and counts every row', async () => {
      const parent = await seedLogParent()
      await queryTestDatabase(
        `INSERT INTO audit_logs (table_name, record_id, action, changed_at)
       SELECT 'cleanup_test', g, 'UPDATE'::audit_action, $1::timestamptz FROM generate_series(1, 300) AS g`,
        [old()],
      )
      for (let i = 0; i < 3; i++) await seedLogAt(parent, old())

      const res = await cleanup().expect(200)

      expect(deletedCount(res)).toBe(303)
      expect(await markedAudit()).toBe(0)
      expect(await allLogs()).toBe(0)
    })

    it('reports zero when there is nothing to delete', async () => {
      const empty = await cleanup().expect(200)
      expect(deletedCount(empty)).toBe(0)

      await seedAudit(recent())
      const onlyRecent = await cleanup().expect(200)
      expect(deletedCount(onlyRecent)).toBe(0)
      expect(await markedAudit()).toBe(1)
    })

    it('can be called again: the second call deletes nothing more', async () => {
      await seedAudit(old())
      await seedAudit(recent())

      const first = await cleanup().expect(200)
      const second = await cleanup().expect(200) // not held back by a minimum gap

      expect(deletedCount(first)).toBe(1)
      expect(deletedCount(second)).toBe(0)
      expect(await markedAudit()).toBe(1)
    })

    it('cleans each table independently', async () => {
      const parent = await seedLogParent()
      await seedAudit(old())
      await seedLogAt(parent, recent())

      const onlyAudit = await cleanup().expect(200)
      expect(deletedCount(onlyAudit)).toBe(1)
      expect(await allLogs()).toBe(1)

      await seedLogAt(parent, old())
      await seedAudit(recent())

      const onlyLogs = await cleanup().expect(200)
      expect(deletedCount(onlyLogs)).toBe(1)
      expect(await markedAudit()).toBe(1)
    })

    it('leaves every other table, the job records and the recent audit trail alone', async () => {
      const member = await seedMember(1)
      const task = await seedScheduledTask({ assignedTo: member })
      await seedTaskItem(task, 'A', 1)
      await seedInstance(task, member)
      await seedConfig(task, '1 day')
      await job(JOBS.send.name).expect(200) // creates a job record
      await seedAudit(old())

      const tables = ['members', 'tasks', 'task_items', 'task_instances', 'notification_configs', 'job_runs']
      const sizes = () => Promise.all(tables.map((t) => count(`SELECT count(*)::int AS n FROM ${t}`)))
      const written = () => count(`SELECT count(*)::int AS n FROM audit_logs WHERE table_name <> 'cleanup_test'`)
      const sizesBefore = await sizes()
      const writtenBefore = await written()
      expect(writtenBefore).toBeGreaterThan(0) // the triggers wrote rows for the data above

      await cleanup().expect(200)

      expect(await sizes()).toEqual(sizesBefore)
      expect(await written()).toBe(writtenBefore)
    })

    it('finishes the cleanup on a retry after a failure, without leaking the cause', async () => {
      const parent = await seedLogParent()
      await seedAudit(old())
      await seedAudit(recent())
      await seedLogAt(parent, old())
      await seedLogAt(parent, recent())

      const failed = await withTableMissing('notification_logs', () => cleanup())
      expect(failed.status).toBe(500)
      expect(JSON.stringify(failed.body)).not.toContain('notification_logs')

      await cleanup().expect(200) // nothing is held back after a failure

      expect(await markedAudit()).toBe(1) // only the recent audit row is left
      expect(await allLogs()).toBe(1) // only the recent log is left
    })

    describe('as a destructive endpoint', () => {
      it.each<[string, () => Record<string, string>]>([
        ['no credentials', () => ({})],
        ['basic auth only', () => ({ Authorization: basic(creds.user, creds.pass) })],
        ['the secret header only', () => ({ [creds.headerName]: creds.headerValue })],
        ['a wrong password', () => ({ ...goodHeaders(), Authorization: basic(creds.user, `${creds.pass}x`) })],
      ])('deletes nothing for %s', async (_label, headers) => {
        const parent = await seedLogParent()
        await seedAudit(old())
        await seedLogAt(parent, old())

        await cleanup(headers()).expect(401)

        expect(await markedAudit()).toBe(1)
        expect(await allLogs()).toBe(1)
      })

      it.each(['post', 'put', 'delete'] as const)('does not delete anything on %s', async (method) => {
        await seedAudit(old())

        await request(workerApp)[method]('/jobs/cleanup').set(goodHeaders()).expect(404)

        expect(await markedAudit()).toBe(1)
      })

      it('is not served by the API app', async () => {
        await seedAudit(old())

        await request(serverApp).get('/jobs/cleanup').set(goodHeaders()).expect(404)

        expect(await markedAudit()).toBe(1)
      })
    })
  })

  // =========================================================================================

  describe('security', () => {
    const routes = [JOBS.generate.name, JOBS.send.name, 'status', 'cleanup']

    const wrong: [string, () => Record<string, string>][] = [
      ['no credentials', () => ({})],
      ['basic auth only', () => ({ Authorization: basic(creds.user, creds.pass) })],
      ['the secret header only', () => ({ [creds.headerName]: creds.headerValue })],
      ['a wrong password', () => ({ ...goodHeaders(), Authorization: basic(creds.user, `${creds.pass}x`) })],
      ['a wrong user', () => ({ ...goodHeaders(), Authorization: basic(`${creds.user}x`, creds.pass) })],
      ['a wrong header value', () => ({ ...goodHeaders(), [creds.headerName]: `${creds.headerValue}x` })],
      ['an empty header value', () => ({ ...goodHeaders(), [creds.headerName]: '' })],
      [
        'a prefix of the right password',
        () => ({ ...goodHeaders(), Authorization: basic(creds.user, creds.pass.slice(0, -1)) }),
      ],
      ['a non-basic scheme', () => ({ ...goodHeaders(), Authorization: 'Bearer abc' })],
      ['malformed basic credentials', () => ({ ...goodHeaders(), Authorization: 'Basic !!!not-base64' })],
      [
        'basic credentials without a colon',
        () => ({ ...goodHeaders(), Authorization: `Basic ${Buffer.from('nocolon').toString('base64')}` }),
      ],
    ]

    it.each(routes)('accepts the right credentials on %s', async (path) => {
      await job(path).expect(200)
    })

    it.each(wrong)('rejects %s with 401, and runs nothing', async (_label, headers) => {
      const res = await job(JOBS.send.name, headers())

      expect(res.status).toBe(401)
      expect(res.headers['www-authenticate']).toMatch(/^Basic/i)
      expect(await jobRow(JOBS.send.name)).toBeNull()
    })

    it.each(routes)('rejects a request without credentials on %s', async (path) => {
      await job(path, {}).expect(401)
      expect(await jobRow(JOBS.send.name)).toBeNull()
      expect(await jobRow(JOBS.generate.name)).toBeNull()
    })

    it('gives the same answer whichever check failed', async () => {
      const requestId = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12} /i
      const answers = new Set<string>()

      for (const [, headers] of wrong) {
        const res = await job(JOBS.send.name, headers())
        expect(res.status).toBe(401)

        const message = String(res.body.metadata?.responseStatusInfo?.errMsg)
        expect(message).toMatch(requestId)

        answers.add(
          JSON.stringify({
            status: res.status,
            challenge: res.headers['www-authenticate'],
            message: message.replace(requestId, ''),
            data: res.body.data,
          }),
        )
      }

      expect(answers.size).toBe(1)
    })

    it('does not accept an API bearer token', async () => {
      const token = tokenWithPermissionNames('TASKSVC_TASK_READ')
      await request(workerApp).get(`/jobs/v1/${JOBS.send.name}`).set('Authorization', `Bearer ${token}`).expect(401)
    })

    it('answers 401 for an unknown job without credentials, and 404 with them', async () => {
      await job('does-not-exist', {}).expect(401) // does not reveal which jobs exist
      await job('does-not-exist').expect(404)
    })

    it('supports GET only', async () => {
      await request(workerApp).post(`/jobs/v1/${JOBS.send.name}`).set(goodHeaders()).expect(404)
      await request(workerApp).delete(`/jobs/v1/${JOBS.send.name}`).set(goodHeaders()).expect(404)
      expect(await jobRow(JOBS.send.name)).toBeNull()
    })

    it('keeps the health check public', async () => {
      await request(workerApp).get('/api/tests/ping').expect(200)
    })
  })

  describe('the worker and the API are separate apps', () => {
    it('does not serve the API from the worker', async () => {
      const token = tokenWithPermissionNames('TASKSVC_MEMBER_READ', 'TASKSVC_TASK_READ')

      await authenticated(workerApp, token).get('/api/v1/members').expect(404)
      await authenticated(workerApp, token).get('/api/v1/tasks').expect(404)
    })

    it('does not serve the job endpoints from the API', async () => {
      await request(serverApp).get(`/jobs/v1/${JOBS.send.name}`).set(goodHeaders()).expect(404)
      await request(serverApp).get('/jobs/v1/status').set(goodHeaders()).expect(404)
      expect(await jobRow(JOBS.send.name)).toBeNull()
    })

    it('serves the health check from both', async () => {
      await request(serverApp).get('/api/tests/ping').expect(200)
      await request(workerApp).get('/api/tests/ping').expect(200)
    })

    it('does not authenticate the job endpoints through the auth service', async () => {
      // the invalid token would be refused by the auth service, but the worker never asks it
      await request(workerApp)
        .get(`/jobs/v1/${JOBS.send.name}`)
        .set({ ...goodHeaders(), 'x-unused': testAuthTokens.invalid })
        .expect(200)
    })
  })

  // keeps the helper imports honest for suites that extend this file
  void [seedTask, seedInstanceItem]
})
