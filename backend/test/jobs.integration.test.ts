import type { Express } from 'express'
import { createTask } from 'node-cron'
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

import type { ScheduledJob } from '@/api/jobs/jobs.types'
import { env } from '@/config/env'
import type { JobRunner } from '@/workers/job.runner'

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
  generate: { name: 'generate-instances', gapSeconds: 5 * 60 - 10 },
  send: { name: 'send-notifications', gapSeconds: 5 * 60 - 10 },
  cleanup: { name: 'cleanup', gapSeconds: 23 * 60 * 60 },
  monitor: { name: 'monitor-jobs', gapSeconds: 5 * 60 - 10 },
} as const

type Json = Record<string, unknown>
type Outcome = { job: string; ran: boolean; result: Json; nextRunAt: Date | null }

// ---- time ----
// Reminders are due relative to the real clock, because the jobs decide with new Date().
const at = (offsetMs: number) => new Date(Date.now() + offsetMs)
const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z')
const inDays = (days: number) => iso(Date.now() + days * DAY)
const plusDays = (isoDate: string, days: number) => iso(Date.parse(isoDate) + days * DAY)
/** Wall-clock time (HH:MM:SS) of an instant in a zone that is a whole number of hours ahead of UTC and has no DST. */
const clock = (instant: Date, offsetHours = 0) =>
  new Date(instant.getTime() + offsetHours * HOUR).toISOString().slice(11, 19)

describe('jobs integration', () => {
  let workerApp: Express
  let serverApp: Express
  let creds: { user: string; pass: string; headerName: string; headerValue: string }
  let keepDays: number
  let jobs: ScheduledJob[]
  let runner: JobRunner
  let createJobs: typeof import('@/workers/job.definitions').createJobs
  let JobScheduler: typeof import('@/workers/job.scheduler').JobScheduler
  let DigestDispatcher: typeof import('@/notifications/digest.dispatcher').DigestDispatcher
  let NotificationDispatchRepository: typeof import('@/notifications/dispatch.repository').NotificationDispatchRepository
  let MembersRepository: typeof import('@/api/members/members.repository').MembersRepository
  let createEmailSender: typeof import('@/notifications/emailSender').createEmailSender

  beforeAll(async () => {
    stubAuthService()
    stubNotificationService() // after the auth stub, which clears every nock rule first
    await initializeTestDatabase()

    creds = {
      user: env.jobs.basicUser,
      pass: env.jobs.basicPassword,
      headerName: env.jobs.headerName,
      headerValue: env.jobs.headerValue,
    }

    keepDays = env.audit.daysToKeep

    const { createApp } = await import('../src/app')
    workerApp = await createApp(false)
    serverApp = await createApp(true)

    ;({ createJobs } = await import('../src/workers/job.definitions'))
    const { JobRunner } = await import('../src/workers/job.runner')
    ;({ JobScheduler } = await import('../src/workers/job.scheduler'))
    ;({ DigestDispatcher } = await import('../src/notifications/digest.dispatcher'))
    ;({ NotificationDispatchRepository } = await import('../src/notifications/dispatch.repository'))
    ;({ MembersRepository } = await import('../src/api/members/members.repository'))
    ;({ createEmailSender } = await import('../src/notifications/emailSender'))
    jobs = createJobs()
    runner = new JobRunner()
  })

  afterAll(async () => {
    restoreAuthService()
    await closeTestDatabase()
  })

  beforeEach(async () => {
    await resetTestDatabase() // empties job_runs too, so every test starts with no job history
    resetOutbox()
  })

  // ---- calling the endpoints and running the jobs ----

  const basic = (user: string, pass: string) => `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`
  const goodHeaders = (): Record<string, string> => ({
    Authorization: basic(creds.user, creds.pass),
    [creds.headerName]: creds.headerValue,
  })
  const endpoint = (path: string, headers: Record<string, string> = goodHeaders()) =>
    request(workerApp).get(`/job/v1/${path}`).set(headers)

  /** What the scheduler does on every tick of a job. */
  async function trigger(name: string): Promise<Outcome> {
    const job = jobs.find((j) => j.name === name)
    if (!job) throw new Error(`No job named ${name}`)
    return runner.run(job, job.execute)
  }

  /** Makes the job eligible again, as if its minimum gap had passed. */
  const makeDue = (name: string) =>
    queryTestDatabase(`UPDATE job_runs SET next_run_at = now() - interval '1 second' WHERE name = $1`, [name])

  async function run(name: string): Promise<Outcome> {
    await makeDue(name)
    return trigger(name)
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

  describe('the run gate (every job)', () => {
    it.each(Object.values(JOBS))('$name: the first call runs and records the run', async ({ name }) => {
      const outcome = await trigger(name)

      expect(outcome).toMatchObject({ job: name, ran: true, nextRunAt: null })
      expect(outcome.result).toEqual(expect.any(Object))

      const row = await jobRow(name)
      expect(row).toMatchObject({ status: 'successful', runCount: 1, failureCount: 0, lastError: null })
      expect(row?.lastSuccessAt).not.toBeNull()
      expect(row?.lastDurationMs).toBeGreaterThanOrEqual(0)
      expect(row?.lastResult).toEqual(outcome.result)
    })

    it.each(Object.values(JOBS))(
      '$name: waits $gapSeconds seconds from the start of a run',
      async ({ name, gapSeconds }) => {
        await trigger(name)

        expect((await jobRow(name))?.gapSeconds).toBe(gapSeconds)
      },
    )

    it.each(Object.values(JOBS))('$name: a call before the gap has passed does not run the job', async ({ name }) => {
      await trigger(name)

      const outcome = await trigger(name) // skipping is a normal outcome, not an error
      expect(outcome).toMatchObject({ job: name, ran: false, result: { reason: 'too_early' } })
      expect(outcome.nextRunAt?.getTime()).toBeGreaterThan(Date.now())

      expect((await jobRow(name))?.runCount).toBe(1) // not counted as a run
    })

    it.each(Object.values(JOBS))('$name: runs again once the gap has passed', async ({ name }) => {
      await trigger(name)

      const second = await run(name)
      expect(second.ran).toBe(true)
      expect((await jobRow(name))?.runCount).toBe(2)
    })

    it('does not skip a job because the other one just ran', async () => {
      await trigger(JOBS.send.name)

      const outcome = await trigger(JOBS.generate.name)
      expect(outcome).toMatchObject({ job: JOBS.generate.name, ran: true })
    })

    it.each(Object.values(JOBS))('$name: only one of two simultaneous calls runs', async ({ name }) => {
      const outcomes = await Promise.all([trigger(name), trigger(name)])

      expect(outcomes.filter((o) => o.ran)).toHaveLength(1)
      expect((await jobRow(name))?.runCount).toBe(1)
    })

    it('reports another run in progress, and does not start a second one', async () => {
      await queryTestDatabase(
        `INSERT INTO job_runs (name, status, last_started_at, next_run_at, run_count)
         VALUES ($1, 'running', now() - interval '1 minute', now() - interval '1 second', 1)`,
        [JOBS.send.name],
      )

      const outcome = await trigger(JOBS.send.name)

      expect(outcome).toMatchObject({ ran: false, result: { reason: 'already_running' } })
      expect(await jobRow(JOBS.send.name)).toMatchObject({ status: 'running', runCount: 1 })
    })

    it('takes over a run that has been "running" for longer than the maximum runtime', async () => {
      await queryTestDatabase(
        `INSERT INTO job_runs (name, status, last_started_at, next_run_at, run_count)
         VALUES ($1, 'running', now() - interval '11 minutes', now() - interval '10 minutes', 1)`,
        [JOBS.send.name],
      )

      const outcome = await trigger(JOBS.send.name)

      expect(outcome).toMatchObject({ ran: true })
      expect(await jobRow(JOBS.send.name)).toMatchObject({ status: 'successful', runCount: 2 })
    })

    it.each([
      [JOBS.send.name, 'notification_logs'],
      [JOBS.generate.name, 'tasks'],
      [JOBS.cleanup.name, 'notification_logs'],
    ])('%s: a failing run throws, is recorded, and may be retried straight away', async (name, table) => {
      await withTableMissing(table, () => expect(trigger(name)).rejects.toThrow())

      expect(await jobRow(name)).toMatchObject({ status: 'failed', runCount: 1, failureCount: 1 })
      expect((await jobRow(name))?.lastError).toEqual(expect.any(String))
      expect((await jobRow(name))?.lastSuccessAt).toBeNull()

      // no waiting for the gap after a failure
      const retry = await trigger(name)
      expect(retry).toMatchObject({ ran: true })
      expect(await jobRow(name)).toMatchObject({ status: 'successful', runCount: 2, failureCount: 1, lastError: null })
    })
  })

  describe('status', () => {
    it('is empty before any job has run', async () => {
      const res = await endpoint('status').expect(200)
      expect(res.body.data).toEqual([])
    })

    it('lists every job that has run, ordered by name', async () => {
      await trigger(JOBS.send.name)
      await trigger(JOBS.generate.name)

      const res = await endpoint('status').expect(200)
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
      await withTableMissing('notification_logs', () => expect(trigger(JOBS.send.name)).rejects.toThrow())

      const res = await endpoint('status').expect(200)
      expect(res.body.data[0]).toMatchObject({
        [STATUS.name]: JOBS.send.name,
        [STATUS.status]: 'failed',
        [STATUS.failureCount]: 1,
      })
      expect(res.body.data[0][STATUS.lastError]).toEqual(expect.any(String))
      expect(res.body.data[0][STATUS.lastSuccessAt]).toBe('')
    })

    it('does not run, or change, any job', async () => {
      await trigger(JOBS.send.name)
      const before = await jobRow(JOBS.send.name)

      await endpoint('status').expect(200)

      expect(await jobRow(JOBS.send.name)).toEqual(before)
      expect(await jobRow(JOBS.generate.name)).toBeNull()
    })
  })

  // =========================================================================================

  describe('generate-instances', () => {
    it('creates the missing instances of an active task with task start date', async () => {
      const member = await seedMember(1)
      const startDate = inDays(1.5)
      const task = await seedScheduledTask({ assignedTo: member, recurrence: 7, startDate })
      await seedTaskItem(task, 'Living room', 1)
      const retired = await seedTaskItem(task, 'Retired', 2)
      await queryTestDatabase('UPDATE task_items SET is_active = false WHERE id = $1', [retired])

      const outcome = await runGenerate()

      expect(outcome.result).toMatchObject({ tasks: 1, created: 1, failed: 0 })
      const instances = await instancesOf(task)
      expect(instances).toHaveLength(1)
      expect(instances[0]?.dueDate.toISOString()).toBe(new Date(startDate).toISOString())
      expect(instances.every((i) => i.status === 'pending' && i.assignedTo === member)).toBe(true)
      expect(await countFor('task_instance_items', task)).toBe(1) // one active item per instance
    })

    it('creates the missing instances of an active task with task instance completed date', async () => {
      const member = await seedMember(1)
      const startDate = inDays(-10)
      const completedDate = inDays(-7)
      const task = await seedScheduledTask({ assignedTo: member, recurrence: 7, startDate })
      const instance = await seedInstance(task, member, plusDays(startDate, 0))
      await queryTestDatabase(
        'UPDATE task_instances SET status=$1, completed_at = $2, completed_by = $3 WHERE id = $4',
        ['completed', completedDate, member, instance],
      )

      const outcome = await runGenerate()

      expect(outcome.result).toMatchObject({ tasks: 1, created: 1, failed: 0 })
      const instances = await instancesOf(task)
      expect(instances).toHaveLength(2)
      expect(instances[1]?.dueDate.toISOString()).toBe(new Date(plusDays(completedDate, 7)).toISOString())
      expect(instances[0]?.status).toBe('completed')
      expect(instances[1]?.status).toBe('pending')
    })

    describe('after an instance was skipped', () => {
      const noonToday = () => new Date().toISOString().slice(0, 10) + 'T12:00:00Z' // members are in UTC
      const setStatus = (id: string, status: 'skipped' | 'pending') =>
        queryTestDatabase('UPDATE task_instances SET status = $1 WHERE id = $2', [status, id])
      const complete = (id: string, memberId: string, completedAt: string) =>
        queryTestDatabase(
          `UPDATE task_instances SET status = 'completed', completed_at = $1, completed_by = $2 WHERE id = $3`,
          [completedAt, memberId, id],
        )
      const pendingOf = async (taskId: string) =>
        (await instancesOf(taskId)).filter((i) => i.status === 'pending').map((i) => iso(i.dueDate.getTime()))

      /** A task whose first instance, due on its start date, was skipped. */
      async function seedSkipped(startDate: string, recurrence = 7, endDate: string | null = null) {
        const member = await seedMember(1)
        const task = await seedScheduledTask({ assignedTo: member, recurrence, startDate, endDate })
        const instance = await seedInstance(task, member, startDate)
        await setStatus(instance, 'skipped')
        return { member, task, instance }
      }

      // [due date of the skipped one, due date of the next one], in days from today, for a weekly task
      it.each([
        [2, 9],
        [0, 7],
        [-1, 6],
        [-7, 0], // due today, even if the time has passed
        [-8, 6],
        [-30, 5], // no backlog
      ])('creates only the next one that is not over (%i -> %i)', async (skipped, next) => {
        const { task } = await seedSkipped(plusDays(noonToday(), skipped))

        expect((await runGenerate()).result).toMatchObject({ created: 1, failed: 0 })
        expect(await pendingOf(task)).toEqual([plusDays(noonToday(), next)])

        expect((await runGenerate()).result).toMatchObject({ created: 0 })
      })

      it('continues after a skip that followed a completion, and after a completion that followed a skip', async () => {
        const { member, task, instance } = await seedSkipped(plusDays(noonToday(), -10))
        await complete(instance, member, plusDays(noonToday(), -8))
        await runGenerate()
        expect(await pendingOf(task)).toEqual([plusDays(noonToday(), -1)])

        await setStatus(only(await instanceIds(task), 1), 'skipped')
        await runGenerate()
        expect(await pendingOf(task)).toEqual([plusDays(noonToday(), 6)])

        await complete(only(await instanceIds(task), 2), member, noonToday())
        await runGenerate()
        expect(await pendingOf(task)).toEqual([plusDays(noonToday(), 7)])
      })

      it('counts from the date it was rescheduled to', async () => {
        const { task, instance } = await seedSkipped(noonToday())
        await queryTestDatabase('UPDATE task_instances SET due_date = $1 WHERE id = $2', [
          plusDays(noonToday(), 2),
          instance,
        ])

        await runGenerate()

        expect(await pendingOf(task)).toEqual([plusDays(noonToday(), 9)])
      })

      it('does not get stuck when it was rescheduled to an earlier date', async () => {
        const { task, instance } = await seedSkipped(plusDays(noonToday(), 2), 1)
        await queryTestDatabase('UPDATE task_instances SET due_date = $1 WHERE id = $2', [
          plusDays(noonToday(), 1),
          instance,
        ])

        await runGenerate()

        expect(await pendingOf(task)).toEqual([plusDays(noonToday(), 3)])
      })

      it('adds nothing while a later one is pending, even if that is overdue', async () => {
        const { member, task } = await seedSkipped(plusDays(noonToday(), -20))
        const later = await seedInstance(task, member, plusDays(noonToday(), -13))

        expect((await runGenerate()).result).toMatchObject({ created: 0 })
        expect(await instanceIds(task)).toHaveLength(2)
        expect(await instanceIds(task)).toContain(later)
      })

      it('adds nothing when the skipped one is reopened and completed after the next one was created', async () => {
        const { member, task, instance } = await seedSkipped(plusDays(noonToday(), -1))
        await runGenerate()
        await complete(instance, member, noonToday())

        expect((await runGenerate()).result).toMatchObject({ created: 0 })
        expect(await pendingOf(task)).toEqual([plusDays(noonToday(), 6)])
      })

      it('adds nothing after the end date', async () => {
        const { task } = await seedSkipped(noonToday(), 7, plusDays(noonToday(), 6))

        expect((await runGenerate()).result).toMatchObject({ created: 0 })
        expect(await pendingOf(task)).toEqual([])
      })

      it('fails only that task when the timezone of the assignee is invalid', async () => {
        const { member, task } = await seedSkipped(noonToday())
        await breakTimezone(member)

        expect((await runGenerate()).result).toMatchObject({ tasks: 1, created: 0, failed: 1 })
        expect(await pendingOf(task)).toEqual([])
      })

      it('goes by the day and the clock of the assignee', async () => {
        const { createTaskLifecycle } = await import('../src/domain')
        const next = (due: string, timeZone: string, now: string) =>
          iso(
            createTaskLifecycle()
              .dateAfterSkip({ dueDate: new Date(due), originalDueDate: new Date(due) }, 1, timeZone, new Date(now))
              .getTime(),
          )

        // 02:00 UTC on March 11 is still March 10 in New York, so what was due there on the 10th at 09:00 is not over
        expect(next('2026-03-09T13:00:00Z', 'America/New_York', '2026-03-11T02:00:00Z')).toBe('2026-03-10T13:00:00Z')
        expect(next('2026-03-09T13:00:00Z', 'UTC', '2026-03-11T02:00:00Z')).toBe('2026-03-11T13:00:00Z')
        // 09:00 stays 09:00 when the clocks change, on March 8
        expect(next('2026-03-07T14:00:00Z', 'America/New_York', '2026-03-07T15:00:00Z')).toBe('2026-03-08T13:00:00Z')
      })
    })

    it('attributes everything it creates to the system actor', async () => {
      const member = await seedMember(1)
      const task = await seedScheduledTask({ assignedTo: member, recurrence: 14, startDate: inDays(1.5) })
      await seedTaskItem(task, 'Living room', 1)

      await runGenerate()

      const first = only(await instanceIds(task), 0)
      expect(await readAuditRows('task_instances', first)).toEqual([{ action: 'INSERT', changedBy: '0' }])
      expect(
        await count(
          `SELECT count(*)::int AS n FROM audit_logs WHERE table_name = 'task_instance_items' AND changed_by = 0`,
        ),
      ).toBe(1)
    })

    it('is idempotent: a second run creates nothing and keeps every instance', async () => {
      const member = await seedMember(1)
      const task = await seedScheduledTask({ assignedTo: member, recurrence: 7, startDate: inDays(1.5) })
      await runGenerate()
      const ids = await instanceIds(task)

      const second = await runGenerate()

      expect(second.result).toMatchObject({ tasks: 1, created: 0, failed: 0 })
      expect(await instanceIds(task)).toEqual(ids)
    })

    it('does not create again when next instance exists', async () => {
      const member = await seedMember(1)
      const task = await seedScheduledTask({ assignedTo: member, recurrence: 7, startDate: inDays(1.5) })
      await runGenerate()
      const ids = await instanceIds(task)
      await queryTestDatabase('DELETE FROM task_instances WHERE id = ANY($1::bigint[])', [ids.slice(-3)])
      expect(await instanceIds(task)).toHaveLength(0)

      const outcome = await runGenerate()

      expect(outcome.result).toMatchObject({ created: 1 })
      expect(await instanceIds(task)).toHaveLength(1)
    })

    it('handles several tasks in one run', async () => {
      const member = await seedMember(1)
      const startDate = inDays(1.5)
      const first = await seedScheduledTask({ assignedTo: member, recurrence: 7, startDate, title: 'First' })
      const second = await seedScheduledTask({ assignedTo: member, recurrence: 7, startDate, title: 'Second' })

      const outcome = await runGenerate()

      expect(outcome.result).toMatchObject({ tasks: 2, created: 2, failed: 0 })
      expect(await instanceIds(first)).toHaveLength(1)
      expect(await instanceIds(second)).toHaveLength(1)
    })

    it('skips inactive tasks', async () => {
      const member = await seedMember(1)
      const task = await seedScheduledTask({
        assignedTo: member,
        recurrence: 7,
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
        recurrence: 7,
        startDate: '2026-01-01T00:00:00Z',
        endDate: '2026-02-01T00:00:00Z',
      })

      const outcome = await runGenerate()

      expect(outcome.result).toMatchObject({ tasks: 1, created: 0 })
      expect(await instanceIds(task)).toEqual([])
    })

    it('stops at the end date of a task that is still running', async () => {
      const member = await seedMember(1)
      const startDate = inDays(1.5)
      const task = await seedScheduledTask({
        assignedTo: member,
        recurrence: 1,
        startDate,
        endDate: plusDays(startDate, 5.04),
      })

      const outcome = await runGenerate()

      expect(outcome.result).toMatchObject({ tasks: 1, created: 1 }) // +0 .. +5 days
      expect(await instanceIds(task)).toHaveLength(1)
    })

    it('keeps going when one task fails, and reports the failure', async () => {
      const broken = await seedMember(1)
      const healthy = await seedMember(2)
      const startDate = inDays(1.5)
      const brokenTask = await seedScheduledTask({
        assignedTo: broken,
        recurrence: 7,
        startDate,
        title: 'Broken',
      })
      const healthyTask = await seedScheduledTask({
        assignedTo: healthy,
        recurrence: 7,
        startDate,
        title: 'Healthy',
      })
      await breakTimezone(broken)

      const outcome = await trigger(JOBS.generate.name) // one bad task does not fail the job

      expect(outcome.result).toMatchObject({ tasks: 2, created: 1, failed: 1 })
      expect(await instanceIds(brokenTask)).toEqual([]) // its own transaction rolled back
      expect(await instanceIds(healthyTask)).toHaveLength(1)
      expect(await jobRow(JOBS.generate.name)).toMatchObject({ status: 'successful', failureCount: 0 })
    })

    it('leaves the result of a run in the job record', async () => {
      const member = await seedMember(1)
      await seedScheduledTask({ assignedTo: member, recurrence: 14, startDate: inDays(1.5) })

      await runGenerate()

      expect((await jobRow(JOBS.generate.name))?.lastResult).toMatchObject({ tasks: 1, created: 1, failed: 0 })
    })
  })

  // =========================================================================================

  describe('send-notifications, regular reminders', () => {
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
        expect(outbox.sent[0]?.subject).toBe('Reminder: CLEAN WINDOWS')
        expect(await logRows()).toMatchObject([
          {
            instanceId: instance,
            configId: config,
            type: 'automatic',
            recipientId: member,
            status: 'sent',
            attempts: 1,
            errorDetails: null,
            subject: 'Reminder: CLEAN WINDOWS',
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
        ['14 days', 14],
        ['30 days', 30],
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
        expect(outbox.sent.map((m) => m.subject)).toEqual(['Reminder: FIRED AN HOUR AGO'])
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
        expect(outbox.sent.map((m) => m.subject)).toEqual(['Reminder: PAST REMINDER'])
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
        ['due long after its reminder would fire', 9 * DAY],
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

        const outcome = await trigger(JOBS.send.name) // failed sends do not fail the job

        expect(outcome.result).toMatchObject({ candidates: 7, due: 7, sent: 0, failed: 7 })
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
        expect(message.subject).toBe('Reminder: <B>BOLD</B> & "QUOTES" SECOND LINE')
        expect(message.htmlBody).toContain('&lt;B&gt;BOLD&lt;/B&gt; &amp; &quot;QUOTES&quot; SECOND LINE')
        expect(message.htmlBody).not.toContain('<b>Bold</b>')
        expect(message.textBody).toContain('<B>BOLD</B> & "QUOTES" SECOND LINE')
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

  describe('send-notifications, one daily email', () => {
    const NOW = new Date('2026-03-10T05:01:00Z') // 5:01 in UTC
    const minutesLater = (minutes: number) => new Date(NOW.getTime() + minutes * MIN)

    /** What the job does, at a time of our choice. */
    const sendAt = (now: Date) =>
      new DigestDispatcher(new MembersRepository(), new NotificationDispatchRepository(), createEmailSender()).run(now)

    async function seedDue(assignee: string, title: string, due = '2026-03-10T15:30:00Z') {
      const task = await seedScheduledTask({ assignedTo: assignee, title })
      return { task, instance: await seedInstanceCreatedAt(task, assignee, due, '2026-03-01T00:00:00Z') }
    }
    /** The digest leaves out what was created after 5 in the morning, and these tests run in the past. */
    async function seedInstanceCreatedAt(task: string, assignee: string, due: string, createdAt: string) {
      const [row] = await queryTestDatabase<{ id: string | number | bigint }>(
        `INSERT INTO task_instances (task_id, due_date, original_due_date, assigned_to, original_assigned_to, created_at)
         VALUES ($1, $2, $2, $3, $3, $4) RETURNING id`,
        [task, due, assignee, createdAt],
      )
      return String(row?.id)
    }
    const setTimezone = (memberId: string, timezone: string) =>
      queryTestDatabase('UPDATE members SET timezone = $2 WHERE id = $1', [memberId, timezone])

    it('sends one email with every task that is due today, in order of time', async () => {
      const member = await seedMember(1)
      const evening = await seedDue(member, 'Evening', '2026-03-10T18:00:00Z')
      const morning = await seedDue(member, 'Morning', '2026-03-10T09:00:00Z')
      await seedDue(member, 'Tomorrow', '2026-03-11T09:00:00Z')

      const result = await sendAt(NOW)

      expect(result).toEqual({ members: 1, sent: 1, failed: 0 })
      expect(outbox.sent).toHaveLength(1)
      const message = only(outbox.sent, 0)
      expect(message.recipients.to).toEqual(['member1@example.test'])
      expect(message.subject).toBe('Task(s) Due Today')
      expect(message.textBody).toMatch(
        /^2 tasks due today, .*March 10, 2026[^]*- MORNING \(9:00\sAM\)\n- EVENING \(6:00\sPM\)$/,
      )
      const log = {
        configId: null,
        type: 'manual',
        recipientId: member,
        status: 'sent',
        attempts: 1,
        errorDetails: null,
        subject: 'Task(s) Due Today',
      }
      expect(await logRows()).toEqual([
        { ...log, id: expect.any(String), instanceId: morning.instance },
        { ...log, id: expect.any(String), instanceId: evening.instance },
      ])
    })

    it('writes one log per task, for one email', async () => {
      const member = await seedMember(1)
      for (const title of ['A', 'B', 'C', 'D']) await seedDue(member, title)

      await sendAt(NOW)

      expect(outbox.sent).toHaveLength(1)
      expect(await logRows()).toHaveLength(4)
    })

    it('records the tasks of the attempt that was sent, not of an earlier one', async () => {
      const member = await seedMember(1)
      const { instance } = await seedDue(member, 'Done in between')
      const open = await seedDue(member, 'Still open')
      outbox.status = 500
      await sendAt(NOW)
      await setInstanceStatus(instance, 'completed', member)

      outbox.status = 200
      await sendAt(minutesLater(15))

      expect(await logRows()).toMatchObject([{ instanceId: open.instance, status: 'sent', attempts: 2 }])
    })

    it('needs no reminder configuration, and ignores the ones there are', async () => {
      const member = await seedMember(1)
      const { task } = await seedDue(member, 'Configured')
      await seedConfig(task, '1 day')
      await seedConfig(task, '00:15:00')
      await seedDue(member, 'Not configured')

      await sendAt(NOW)

      expect(outbox.sent).toHaveLength(1)
      expect(await logRows()).toHaveLength(2)
    })

    it('includes the whole day and nothing else', async () => {
      const member = await seedMember(1)
      await seedDue(member, 'Yesterday', '2026-03-09T23:59:59Z')
      await seedDue(member, 'First', '2026-03-10T00:00:00Z')
      await seedDue(member, 'Last', '2026-03-10T23:59:59Z')
      await seedDue(member, 'Tomorrow', '2026-03-11T00:00:00Z')

      await sendAt(NOW)

      const { textBody } = only(outbox.sent, 0)
      expect(textBody).toContain('FIRST')
      expect(textBody).toContain('LAST')
      expect(textBody).not.toContain('YESTERDAY')
      expect(textBody).not.toContain('TOMORROW')
    })

    it.each<[string, string, string]>([
      // timezone, a moment before 5:00 there, the first run after 5:00 there
      ['UTC', '2026-03-10T04:46:00Z', '2026-03-10T05:01:00Z'],
      ['America/New_York', '2026-03-10T08:46:00Z', '2026-03-10T09:01:00Z'],
      ['Asia/Kathmandu', '2026-03-09T23:01:00Z', '2026-03-09T23:16:00Z'], // UTC+5:45
      ['Asia/Kolkata', '2026-03-09T23:16:00Z', '2026-03-09T23:31:00Z'], // UTC+5:30
    ])('%s: sends at 5 in the morning there, for the day it is there', async (timezone, before, after) => {
      const member = await seedMember(1)
      await setTimezone(member, timezone)
      await seedDue(member, 'Due on the 10th', '2026-03-10T12:00:00Z')

      expect(await sendAt(new Date(before))).toMatchObject({ sent: 0 })
      expect(await sendAt(new Date(after))).toMatchObject({ sent: 1 })
      expect(outbox.sent).toHaveLength(1)
    })

    it('sends to each member only their own tasks, by the assignee of the instance', async () => {
      const first = await seedMember(1)
      const second = await seedMember(2)
      await seedDue(first, 'Mine')
      const { instance } = await seedDue(first, 'Delegated')
      await queryTestDatabase('UPDATE task_instances SET assigned_to = $2 WHERE id = $1', [instance, second])
      await queryTestDatabase(`UPDATE members SET notification_email = 'other@example.test' WHERE id = $1`, [second])

      await sendAt(NOW)

      const byRecipient = Object.fromEntries(outbox.sent.map((m) => [m.recipients.to.join(), m.textBody]))
      expect(Object.keys(byRecipient).sort()).toEqual(['member1@example.test', 'other@example.test'])
      expect(byRecipient['member1@example.test']).not.toContain('DELEGATED')
      expect(byRecipient['other@example.test']).toContain('DELEGATED')
    })

    it('sends once a day, and again the next day', async () => {
      const member = await seedMember(1)
      await seedDue(member, 'Today')
      await seedDue(member, 'Tomorrow', '2026-03-11T10:00:00Z')

      await sendAt(NOW)
      await sendAt(minutesLater(15))
      expect(outbox.sent).toHaveLength(1)

      await sendAt(minutesLater(24 * 60))
      expect(outbox.sent).toHaveLength(2)
      expect(outbox.sent[1]?.textBody).toContain('TOMORROW')
    })

    it('sends only one email when two workers run at the same time', async () => {
      const member = await seedMember(1)
      await seedDue(member, 'Today')

      await Promise.all([sendAt(NOW), sendAt(NOW)])

      expect(outbox.sent).toHaveLength(1)
      expect(await logRows()).toHaveLength(1)
    })

    it('sends nothing when nothing is due, even if a task is added later that day', async () => {
      const member = await seedMember(1)
      expect(await sendAt(NOW)).toMatchObject({ sent: 0 })

      const task = await seedScheduledTask({ assignedTo: member })
      await seedInstanceCreatedAt(task, member, '2026-03-10T15:30:00Z', '2026-03-10T05:30:00Z')
      expect(await sendAt(minutesLater(60))).toMatchObject({ sent: 0 })

      expect(await logRows()).toEqual([])
    })

    it('is not blocked by other logs of the same day', async () => {
      const member = await seedMember(1)
      const { task, instance } = await seedDue(member, 'Today')
      const log = { taskId: task, instanceId: instance, recipientId: member, sentAt: '2026-03-10T01:00:00Z' }
      await seedLog({ ...log, type: 'manual', messageDetails: 'Reminder: TODAY' })
      await seedLog({ ...log, type: 'automatic', configId: await seedConfig(task) })

      expect(await sendAt(NOW)).toMatchObject({ sent: 1 })
    })

    it.each<[string, (ids: { task: string; instance: string; member: string }) => Promise<unknown>]>([
      ['a completed instance', (x) => setInstanceStatus(x.instance, 'completed', x.member)],
      ['a skipped instance', (x) => setInstanceStatus(x.instance, 'skipped', x.member)],
      ['an inactive task', (x) => queryTestDatabase('UPDATE tasks SET is_active = false WHERE id = $1', [x.task])],
    ])('leaves out %s', async (_label, prepare) => {
      const member = await seedMember(1)
      await prepare({ ...(await seedDue(member, 'Closed')), member })

      expect(await sendAt(NOW)).toMatchObject({ sent: 0, failed: 0 })
    })

    it('catches up until noon when the worker was down at 5, but not later', async () => {
      const member = await seedMember(1)
      await seedDue(member, 'Today')

      expect(await sendAt(new Date('2026-03-10T12:01:00Z'))).toMatchObject({ sent: 0 })
      expect(await sendAt(new Date('2026-03-10T11:46:00Z'))).toMatchObject({ sent: 1 })
    })

    it('records a failed send, waits, and then succeeds on the next attempt', async () => {
      const member = await seedMember(1)
      await seedDue(member, 'Today')
      outbox.status = 500

      expect(await sendAt(NOW)).toMatchObject({ sent: 0, failed: 1 })
      expect(await logRows()).toMatchObject([{ status: 'failed', attempts: 1 }])
      expect(only(await logRows(), 0).errorDetails).toContain('500')

      outbox.status = 200
      expect(await sendAt(minutesLater(4))).toMatchObject({ sent: 0 })
      expect(await sendAt(minutesLater(15))).toMatchObject({ sent: 1 })
      expect(await logRows()).toMatchObject([{ status: 'sent', attempts: 2, errorDetails: null }])
    })

    it('gives up after five attempts', async () => {
      const member = await seedMember(1)
      const { task, instance } = await seedDue(member, 'Today')
      await seedLog({
        taskId: task,
        instanceId: instance,
        recipientId: member,
        type: 'manual',
        messageDetails: 'Task(s) Due Today',
        status: 'failed',
        attemptCount: 5,
        sentAt: '2026-03-10T00:00:00Z',
      })

      expect(await sendAt(NOW)).toMatchObject({ sent: 0, failed: 0 })
    })

    it('retries a send that was interrupted, once the claim is stale', async () => {
      const member = await seedMember(1)
      const { task, instance } = await seedDue(member, 'Today')
      await seedLog({
        taskId: task,
        instanceId: instance,
        recipientId: member,
        type: 'manual',
        messageDetails: 'Task(s) Due Today',
        status: 'pending',
        sentAt: NOW.toISOString(),
      })

      expect(await sendAt(minutesLater(5))).toMatchObject({ sent: 0 })
      expect(await sendAt(minutesLater(15))).toMatchObject({ sent: 1 })
    })

    it('skips a member with an unusable timezone, and still emails the others', async () => {
      const broken = await seedMember(1)
      const healthy = await seedMember(2)
      await seedDue(broken, 'Broken')
      await seedDue(healthy, 'Healthy')
      await breakTimezone(broken)

      await sendAt(NOW)

      expect(outbox.sent.map((m) => m.recipients.to)).toEqual([['member2@example.test']])
    })

    it('does not allow a task that was in the email to be deleted', async () => {
      const member = await seedMember(1)
      const { task } = await seedDue(member, 'Today')
      await sendAt(NOW)

      await expect(queryTestDatabase('DELETE FROM tasks WHERE id = $1', [task])).rejects.toThrow('foreign key')
    })

    it('escapes the titles in the HTML body and keeps each on one line', async () => {
      const member = await seedMember(1)
      await seedDue(member, '<b>Bold</b> & "quotes"\nsecond line')

      await sendAt(NOW)

      const message = only(outbox.sent, 0)
      expect(message.textBody).toContain('1 task due today')
      expect(message.htmlBody).toContain('&lt;B&gt;BOLD&lt;/B&gt; &amp; &quot;QUOTES&quot; SECOND LINE')
      expect(message.textBody).toContain('- <B>BOLD</B> & "QUOTES" SECOND LINE')
    })
  })

  // =========================================================================================

  describe('monitor-jobs', () => {
    const monitor = () => run(JOBS.monitor.name)

    /** A job whose last run started some minutes ago, and whose last success was some minutes before that. */
    const seedRun = (o: {
      name?: string
      status: string
      minutesAgo?: number
      successBefore?: number | null
      runCount?: number
    }) =>
      queryTestDatabase(
        `INSERT INTO job_runs (name, status, last_started_at, last_success_at, next_run_at, run_count, last_error)
         VALUES ($1, $2, now() - ($3::int * interval '1 minute'), now() - (($3::int + $4::int) * interval '1 minute'),
                 now(), $5, 'boom <1>')`,
        [
          o.name ?? JOBS.generate.name,
          o.status,
          o.minutesAgo ?? 1,
          o.successBefore === undefined ? 5 : o.successBefore,
          o.runCount ?? 9,
        ],
      )
    const reported = (...names: string[]) => Object.fromEntries(names.map((n) => [n, expect.any(String)]))
    const GENERATE = JOBS.generate.name

    it('sends nothing while all jobs are healthy', async () => {
      await trigger(GENERATE)
      await trigger(JOBS.cleanup.name)

      expect((await monitor()).result).toEqual({ stuck: [], failing: [], alerted: {} })
      expect(outbox.sent).toHaveLength(0)
    })

    it.each<[number, boolean]>([
      [9, false], // may still be working
      [11, true],
    ])('a job that has been running for %i minutes: stuck=%s', async (minutesAgo, stuck) => {
      await seedRun({ status: 'running', minutesAgo })

      expect((await monitor()).result).toMatchObject({ stuck: stuck ? [GENERATE] : [], failing: [] })
      expect(outbox.sent).toHaveLength(stuck ? 1 : 0)
      if (stuck) {
        const message = only(outbox.sent, 0)
        expect(message.recipients.to).toEqual([env.jobs.alertEmail])
        expect(message.subject).toBe('Job alert: generate-instances stuck')
        expect(message.textBody).toContain('running for 11 minutes')
      }
    })

    // [job, status, minutes from the last success to the last start, failing]
    it.each<[string, string, number, boolean]>([
      [GENERATE, 'failed', 10, false], // second run without success
      [GENERATE, 'failed', 15, true], // third
      [GENERATE, 'failed', 13, true], // third, after a success that took two minutes
      [GENERATE, 'running', 15, false], // the third one may still succeed
      [GENERATE, 'running', 20, true],
      [JOBS.cleanup.name, 'failed', 2 * 24 * 60, false],
      [JOBS.cleanup.name, 'failed', 3 * 24 * 60, true],
    ])('%s %s, started %i minutes after the last success: failing=%s', async (name, status, successBefore, failing) => {
      await seedRun({ name, status, successBefore })

      expect((await monitor()).result).toMatchObject({ stuck: [], failing: failing ? [name] : [] })
      expect(outbox.sent).toHaveLength(failing ? 1 : 0)
      if (failing) expect(only(outbox.sent, 0).htmlBody).toContain('boom &lt;1&gt;')
    })

    it.each<[string, number, boolean]>([
      ['failed', 2, false],
      ['failed', 3, true],
      ['running', 3, false],
      ['running', 4, true],
    ])('a job without any success, status %s, run %i: failing=%s', async (status, runCount, failing) => {
      await seedRun({ status, successBefore: null, runCount })

      expect((await monitor()).result).toMatchObject({ failing: failing ? [GENERATE] : [] })
    })

    it('does not count time in which the worker was down', async () => {
      await seedRun({ status: 'successful', minutesAgo: 24 * 60, successBefore: 0 })

      expect((await monitor()).result).toMatchObject({ stuck: [], failing: [] })
    })

    it('counts real failures, and reports a problem that comes back', async () => {
      const failThreeTimes = () =>
        withTableMissing('tasks', async () => {
          for (let i = 0; i < 3; i++) await expect(run(GENERATE)).rejects.toThrow()
        })
      await failThreeTimes()
      expect((await monitor()).result).toEqual({ stuck: [], failing: [GENERATE], alerted: reported(GENERATE) })

      await runGenerate()
      expect((await monitor()).result).toEqual({ stuck: [], failing: [], alerted: {} })

      await failThreeTimes()
      await queryTestDatabase(`UPDATE job_runs SET last_success_at = now() - interval '15 minutes' WHERE name = $1`, [
        GENERATE,
      ])
      expect((await monitor()).result).toMatchObject({ failing: [GENERATE] })
      expect(outbox.sent).toHaveLength(2)
    })

    it('counts interrupted runs, which never record a failure', async () => {
      const job = jobs.find((j) => j.name === GENERATE)
      if (!job) throw new Error('No such job')
      for (let i = 0; i < 4; i++) {
        const started = new Promise<void>((resolve) => {
          void runner.run(job, () => {
            resolve()
            return new Promise<Json>(() => {}) // the worker dies: the run never finishes
          })
        })
        await started
        if (i === 3) break // in progress, after three interrupted ones
        await queryTestDatabase(
          `UPDATE job_runs SET last_started_at = now() - interval '11 minutes', next_run_at = now() WHERE name = $1`,
          [job.name],
        )
      }

      expect(await jobRow(job.name)).toMatchObject({ status: 'running', runCount: 4, failureCount: 0 })
      expect((await monitor()).result).toMatchObject({ stuck: [], failing: [job.name] })
      expect(outbox.sent).toHaveLength(1)
    })

    it('reports a lasting problem once, and again after a day', async () => {
      const { name } = JOBS.cleanup
      await seedRun({ name, status: 'running', minutesAgo: 60 })

      const first = await monitor()
      const second = await monitor()
      expect(second.result).toEqual({ stuck: [name], failing: [], alerted: first.result.alerted })
      expect(outbox.sent).toHaveLength(1)

      await queryTestDatabase(`UPDATE job_runs SET last_result = $2::jsonb WHERE name = $1`, [
        JOBS.monitor.name,
        JSON.stringify({ alerted: { [name]: at(-25 * HOUR).toISOString() } }),
      ])
      await monitor()
      expect(outbox.sent).toHaveLength(2)
      await monitor()
      expect(outbox.sent).toHaveLength(2)
    })

    it('puts several problems in one email', async () => {
      await seedRun({ name: JOBS.cleanup.name, status: 'running', minutesAgo: 60 })
      await seedRun({ name: JOBS.send.name, status: 'failed', successBefore: 60 })

      await monitor()

      expect(outbox.sent.map((m) => m.subject)).toEqual(['Job alert: cleanup stuck, send-notifications failing'])
    })

    it('tries again on the next run when the alert cannot be sent, without repeating earlier alerts', async () => {
      await seedRun({ name: JOBS.cleanup.name, status: 'running', minutesAgo: 60 })
      await monitor()
      await seedRun({ status: 'running', minutesAgo: 60 })
      outbox.status = 500
      await expect(monitor()).rejects.toThrow()

      outbox.status = 200
      expect((await monitor()).result.alerted).toEqual(reported(JOBS.cleanup.name, GENERATE))
      expect(outbox.sent.map((m) => m.subject)).toEqual([
        'Job alert: cleanup stuck',
        'Job alert: generate-instances stuck',
      ])
    })
  })

  describe('cleanup', () => {
    beforeAll(() => {
      if (!(keepDays >= 1)) throw new Error(`env.audit.daysToKeep must be at least 1 for these tests, got ${keepDays}`)
    })

    // Margins of two hours on both sides, because the cutoff is computed when the job runs
    const keepMs = () => keepDays * DAY
    const old = () => at(-(keepMs() + 2 * HOUR)).toISOString() // just outside the retention window
    const recent = () => at(-(keepMs() - 2 * HOUR)).toISOString() // just inside it

    const cleanup = () => run(JOBS.cleanup.name)
    const deletedCount = ({ result }: Outcome) => Number(result.auditLogs) + Number(result.notificationLogs)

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

      const outcome = await cleanup()

      expect(outcome.result).toEqual({ auditLogs: 3, notificationLogs: 4 })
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

        const outcome = await cleanup()

        expect(deletedCount(outcome)).toBe(1)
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

      const outcome = await cleanup()

      expect(deletedCount(outcome)).toBe(3 + 5)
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

      const outcome = await cleanup()

      expect(deletedCount(outcome)).toBe(303)
      expect(await markedAudit()).toBe(0)
      expect(await allLogs()).toBe(0)
    })

    it('reports zero when there is nothing to delete', async () => {
      const empty = await cleanup()
      expect(deletedCount(empty)).toBe(0)

      await seedAudit(recent())
      const onlyRecent = await cleanup()
      expect(deletedCount(onlyRecent)).toBe(0)
      expect(await markedAudit()).toBe(1)
    })

    it('can be called again: the second call deletes nothing more', async () => {
      await seedAudit(old())
      await seedAudit(recent())

      const first = await cleanup()
      const second = await cleanup()

      expect(deletedCount(first)).toBe(1)
      expect(deletedCount(second)).toBe(0)
      expect(await markedAudit()).toBe(1)
    })

    it('cleans each table independently', async () => {
      const parent = await seedLogParent()
      await seedAudit(old())
      await seedLogAt(parent, recent())

      const onlyAudit = await cleanup()
      expect(deletedCount(onlyAudit)).toBe(1)
      expect(await allLogs()).toBe(1)

      await seedLogAt(parent, old())
      await seedAudit(recent())

      const onlyLogs = await cleanup()
      expect(deletedCount(onlyLogs)).toBe(1)
      expect(await markedAudit()).toBe(1)
    })

    it('leaves every other table, the job records and the recent audit trail alone', async () => {
      const member = await seedMember(1)
      const task = await seedScheduledTask({ assignedTo: member })
      await seedTaskItem(task, 'A', 1)
      await seedInstance(task, member)
      await seedConfig(task, '1 day')
      await trigger(JOBS.send.name) // creates a job record
      await seedAudit(old())

      const tables = ['members', 'tasks', 'task_items', 'task_instances', 'notification_configs', 'job_runs']
      const sizes = () => Promise.all(tables.map((t) => count(`SELECT count(*)::int AS n FROM ${t}`)))
      const written = () => count(`SELECT count(*)::int AS n FROM audit_logs WHERE table_name <> 'cleanup_test'`)
      await run(JOBS.cleanup.name) // so that its own job record exists too
      await seedAudit(old())
      const sizesBefore = await sizes()
      const writtenBefore = await written()
      expect(writtenBefore).toBeGreaterThan(0) // the triggers wrote rows for the data above

      await cleanup()

      expect(await sizes()).toEqual(sizesBefore)
      expect(await written()).toBe(writtenBefore)
    })

    it('finishes the cleanup on a retry after a failure', async () => {
      const parent = await seedLogParent()
      await seedAudit(old())
      await seedAudit(recent())
      await seedLogAt(parent, old())
      await seedLogAt(parent, recent())

      await withTableMissing('notification_logs', () => expect(cleanup()).rejects.toThrow())

      await trigger(JOBS.cleanup.name) // nothing is held back after a failure

      expect(await markedAudit()).toBe(1) // only the recent audit row is left
      expect(await allLogs()).toBe(1) // only the recent log is left
    })
  })

  // =========================================================================================

  describe('the schedule', () => {
    it.each([false, true])('runs every job, on a schedule wider than its minimum gap (digest: %s)', (useDigest) => {
      const jobs = createJobs({ ...env.notification, useDigest })
      expect(jobs.map((j) => j.name).sort()).toEqual(
        Object.values(JOBS)
          .map((j) => j.name)
          .sort(),
      )
      for (const job of jobs) {
        const task = createTask(job.cron, () => undefined, { timezone: 'Etc/UTC' })
        const [first, second] = task.getNextRuns(2).map((d) => d.getTime())
        expect(Number(second) - Number(first)).toBeGreaterThan(job.minGapMs)
        void task.destroy()
      }
    })

    it.each([false, true])('never starts two jobs in the same minute (digest: %s)', (useDigest) => {
      const jobs = createJobs({ ...env.notification, useDigest })
      const tasks = jobs.map((job) => createTask(job.cron, () => undefined, { timezone: 'Etc/UTC' }))
      const day = Date.UTC(2026, 0, 1)
      for (let minute = 0; minute < 24 * 60; minute++) {
        const date = new Date(day + minute * MIN)
        expect(tasks.filter((task) => task.match(date)).length).toBeLessThanOrEqual(1)
      }
      for (const task of tasks) void task.destroy()
    })

    it.each([
      [false, ['Reminder: BOTH']],
      [true, []], // the digest does not send reminders, and only sends at 5 in the morning
    ])('digest %s: sends the regular reminders %j', async (useDigest, subjects) => {
      const member = await seedMember(1)
      // a timezone in which it is afternoon or evening now, so that no digest is due whenever this test runs
      const zone = new Date().getUTCHours() >= 12 ? 'UTC' : 'Etc/GMT-12'
      await queryTestDatabase('UPDATE members SET timezone = $2 WHERE id = $1', [member, zone])
      await seedReminder({ assignee: member, due: at(-5 * MIN), title: 'Both' })
      const job = createJobs({ ...env.notification, useDigest }).find((j) => j.name === JOBS.send.name)
      if (!job) throw new Error('No such job')

      await runner.run(job, job.execute)

      expect(outbox.sent.map((m) => m.subject)).toEqual(subjects)
    })

    it.each([false, true])(
      'leaves out only send-notifications when notifications are off (digest: %s)',
      (useDigest) => {
        const jobs = createJobs({ ...env.notification, enabled: false, useDigest })

        expect(jobs.map((j) => j.name).sort()).toEqual([JOBS.cleanup.name, JOBS.generate.name, JOBS.monitor.name])
      },
    )

    const everySecond = (execute: ScheduledJob['execute'], name = 'test-job'): ScheduledJob => ({
      name,
      cron: '* * * * * *',
      minGapMs: 0,
      maxRuntimeMs: MIN,
      execute,
    })

    it('runs jobs on their schedule, keeps going after a failure, and stops', async () => {
      const execute = vi.fn(async () => ({ ok: true }))
      execute.mockRejectedValueOnce(new Error('first run fails'))
      const scheduler = new JobScheduler([everySecond(execute)], runner)

      scheduler.start()
      try {
        await vi.waitFor(() => expect(execute).toHaveBeenCalledTimes(2), { timeout: 5_000 })
      } finally {
        await scheduler.stop()
      }

      const calls = execute.mock.calls.length
      expect(await jobRow('test-job')).toMatchObject({ status: 'successful', failureCount: 1, runCount: calls })
      await new Promise((resolve) => setTimeout(resolve, 1_200))
      expect(execute).toHaveBeenCalledTimes(calls)
    })

    it('waits for a run in progress before it has stopped', async () => {
      let finish = () => {}
      const execute = vi.fn(() => new Promise<Json>((resolve) => (finish = () => resolve({ ok: true }))))
      const scheduler = new JobScheduler([everySecond(execute)], runner)

      scheduler.start()
      await vi.waitFor(() => expect(execute).toHaveBeenCalled(), { timeout: 5_000 })
      let stopped = false
      const stopping = scheduler.stop().then(() => (stopped = true))
      await new Promise((resolve) => setTimeout(resolve, 100))
      expect(stopped).toBe(false)

      finish()
      await stopping
      expect(await jobRow('test-job')).toMatchObject({ status: 'successful', runCount: 1 })
    })
  })

  // =========================================================================================

  describe('security', () => {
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

    it('accepts the right credentials', async () => {
      await endpoint('status').expect(200)
    })

    it.each(wrong)('rejects %s with 401', async (_label, headers) => {
      const res = await endpoint('status', headers())

      expect(res.status).toBe(401)
      expect(res.headers['www-authenticate']).toMatch(/^Basic/i)
    })

    it('gives the same answer whichever check failed', async () => {
      const requestId = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12} /i
      const answers = new Set<string>()

      for (const [, headers] of wrong) {
        const res = await endpoint('status', headers())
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
      await request(workerApp).get('/job/v1/status').set('Authorization', `Bearer ${token}`).expect(401)
    })

    it('answers 401 for an unknown path without credentials, and 404 with them', async () => {
      await endpoint('does-not-exist', {}).expect(401) // does not reveal which paths exist
      await endpoint('does-not-exist').expect(404)
    })

    it('supports GET only', async () => {
      await request(workerApp).post('/job/v1/status').set(goodHeaders()).expect(404)
      await request(workerApp).delete('/job/v1/status').set(goodHeaders()).expect(404)
    })

    it.each(Object.values(JOBS))('$name cannot be started over HTTP', async ({ name }) => {
      for (const app of [workerApp, serverApp]) {
        await request(app).get(`/job/v1/${name}`).set(goodHeaders()).expect(404)
        await request(app).post(`/job/v1/${name}`).set(goodHeaders()).expect(404)
      }
      expect(await jobRow(name)).toBeNull()
    })

    it('keeps the health check public', async () => {
      await request(workerApp).get('/job/v1/tests/ping').expect(200)
    })
  })

  describe('the worker and the API are separate apps', () => {
    it('does not serve the API from the worker', async () => {
      const token = tokenWithPermissionNames('TASKSVC_MEMBER_READ', 'TASKSVC_TASK_READ')

      await authenticated(workerApp, token).get('/api/v1/members').expect(404)
      await authenticated(workerApp, token).get('/api/v1/tasks').expect(404)
    })

    it('does not serve the job endpoints from the API', async () => {
      await request(serverApp).get('/job/v1/status').set(goodHeaders()).expect(404)
    })

    it('answers App Engine warmup requests on the worker, without credentials', async () => {
      await request(workerApp).get('/_ah/warmup').expect(200)
    })

    it('serves the health check from both', async () => {
      await request(serverApp).get('/api/v1/tests/ping').expect(200)
      await request(workerApp).get('/job/v1/tests/ping').expect(200)
    })

    it('does not authenticate the job endpoints through the auth service', async () => {
      // the invalid token would be refused by the auth service, but the worker never asks it
      await request(workerApp)
        .get('/job/v1/status')
        .set({ ...goodHeaders(), 'x-unused': testAuthTokens.invalid })
        .expect(200)
    })
  })

  // keeps the helper imports honest for suites that extend this file
  void [seedTask, seedInstanceItem]
})
