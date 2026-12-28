import { schedule, type ScheduledTask } from 'node-cron'

import type { ScheduledJob } from '@/api/jobs/jobs.types'
import { logger } from '@/lib/logger'
import { getMemoryUsageMB } from '@/utils/common'
import type { JobRunner } from '@/workers/job.runner'

/**
 * Runs jobs on their cron schedule, inside the worker process.
 * Every tick goes through JobRunner, so several workers (e.g. during a deployment) never run the same job twice.
 */
export class JobScheduler {
  private tasks: ScheduledTask[] = []
  private readonly inFlight = new Set<Promise<void>>()

  constructor(
    private readonly jobs: ScheduledJob[],
    private readonly runner: JobRunner,
  ) {}

  start(): void {
    if (this.tasks.length > 0) return
    this.tasks = this.jobs.map((job) =>
      schedule(job.cron, () => this.tick(job), { name: job.name, timezone: 'Etc/UTC' }),
    )
    logger.info({ jobs: this.jobs.map(({ name, cron }) => ({ name, cron })) }, 'Job scheduler started')
  }

  /** Stops scheduling, then waits for the runs in progress, which still need the database. */
  async stop(): Promise<void> {
    await Promise.all(this.tasks.map((task) => task.destroy()))
    this.tasks = []
    await Promise.all(this.inFlight)
  }

  private tick(job: ScheduledJob): Promise<void> {
    const run = this.runJob(job).finally(() => this.inFlight.delete(run))
    this.inFlight.add(run)
    return run
  }

  /** Never rejects: a failed run is logged (and recorded by the runner), and the next tick tries again. */
  private async runJob(job: ScheduledJob): Promise<void> {
    try {
      const { ran, result } = await this.runner.run(job, job.execute)
      if (ran) logger.info({ job: job.name, result, memoryUsageMB: getMemoryUsageMB() }, 'Job finished')
      else logger.debug({ job: job.name, result }, 'Job skipped')
    } catch (err) {
      logger.error({ err, job: job.name, memoryUsageMB: getMemoryUsageMB() }, 'Job failed')
    }
  }
}
