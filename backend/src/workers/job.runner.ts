import { sql } from 'drizzle-orm'

import type { JobRunStatus, JobRunOutcome, JobSpec } from '@/api/jobs/jobs.types'
import { db } from '@/database/drizzle'
import { logger } from '@/lib/logger'

export class JobRunner {
  constructor(private readonly database: typeof db = db) {}

  async run<T extends Record<string, unknown>>(spec: JobSpec, fn: () => Promise<T>): Promise<JobRunOutcome> {
    const runNo = await this.claim(spec)
    if (runNo === null) return this.skipped(spec.name)

    const started = Date.now()
    try {
      const result = await fn()
      await this.finish(spec.name, runNo, Date.now() - started, result)
      return {
        job: spec.name,
        ran: true,
        result,
        nextRunAt: null,
      }
    } catch (err) {
      await this.fail(spec.name, runNo, Date.now() - started, err).catch((e) =>
        logger.error({ err: e, job: spec.name }, 'Could not record job failure'),
      )
      throw err
    }
  }

  async jobRunStatus(): Promise<JobRunStatus[]> {
    const res = await this.database.execute<JobRunStatus>(sql`
      SELECT name,
             status,
             next_run_at          AS "nextRunAt",
             last_started_at      AS "lastStartedAt",
             last_finished_at     AS "lastFinishedAt",
             last_success_at      AS "lastSuccessAt",
             last_duration_ms     AS "lastDurationMs",
             last_result          AS "lastResult",
             last_error           AS "lastError",
             run_count::int       AS "runCount",
             failure_count::int   AS "failureCount"
      FROM job_runs
      ORDER BY name`)
    return res.rows
  }

  /**
   * Atomic claim, using the database clock so instances with different clocks agree.
   * Succeeds only if the gap has passed AND no other run is in progress (or that run is stale).
   * Returns the run number that identifies this run, or null if the call must be skipped.
   */
  private async claim(spec: JobSpec): Promise<number | null> {
    const gapSecs = spec.minGapMs / 1000
    const maxSecs = spec.maxRuntimeMs / 1000

    const res = await this.database.execute<{ run_count: string }>(sql`
      INSERT INTO job_runs AS j (name, status, last_started_at, next_run_at, run_count)
      VALUES (${spec.name}, 'running', now(), now() + make_interval(secs => ${gapSecs}::double precision), 1)
      ON CONFLICT (name) DO UPDATE
        SET status          = 'running',
            last_started_at = now(),
            next_run_at     = now() + make_interval(secs => ${gapSecs}::double precision),
            run_count       = j.run_count + 1
        WHERE j.next_run_at <= now()
          AND (j.status <> 'running'
               OR j.last_started_at < now() - make_interval(secs => ${maxSecs}::double precision))
      RETURNING j.run_count
    `)
    const row = res.rows[0]
    return row ? Number(row.run_count) : null
  }

  // Every write is pinned to the run number, so a run that was taken over can't overwrite the new run's state
  private async finish(name: string, runNo: number, ms: number, result: Record<string, unknown>) {
    await this.database.execute(sql`
      UPDATE job_runs
      SET status = 'successful', last_finished_at = now(), last_success_at = now(),
          last_duration_ms = ${ms}, last_result = ${JSON.stringify(result)}::jsonb, last_error = NULL
      WHERE name = ${name} AND run_count = ${runNo}
    `)
  }

  // A failed run is eligible again immediately (next_run_at = now()), so the next call retries
  private async fail(name: string, runNo: number, ms: number, err: unknown) {
    const message = (err instanceof Error ? err.message : 'Unknown error').slice(0, 2000)
    await this.database.execute(sql`
      UPDATE job_runs
      SET status = 'failed', last_finished_at = now(), last_duration_ms = ${ms}, last_error = ${message},
          failure_count = failure_count + 1, next_run_at = now()
      WHERE name = ${name} AND run_count = ${runNo}
    `)
  }

  private async skipped(name: string): Promise<JobRunOutcome> {
    const res = await this.database.execute<{ status: string; next_run_at: string }>(
      sql`SELECT status, next_run_at FROM job_runs WHERE name = ${name}`,
    )
    const row = res.rows[0]
    return {
      job: name,
      ran: false,
      result: { reason: row?.status === 'running' ? 'already_running' : 'too_early' },
      nextRunAt: row ? new Date(row.next_run_at) : null,
    }
  }
}
