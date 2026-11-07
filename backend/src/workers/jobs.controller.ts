import type { Request, Response } from 'express'

import type { TasksRepository } from '@/api/tasks/tasks.repository'
import type { TaskLifecycleService } from '@/domain/taskLifecycle.service'
import { okResponse } from '@/lib/requestResponse'
import type { NotificationDispatcher } from '@/notifications/dispatcher'
import { JobRunner, type JobSpec, type RunOutcome } from '@/workers/job.runner'
import { generateInstancesJob } from '@/workers/jobs/generateInstances'
import { sendNotificationsJob } from '@/workers/jobs/sendNotifications'

/**
 * Controller for worker jobs. These are not exposed to the public API, but are called by cron jobs or other internal processes.
 * Ideally these should have been a scheduled job in the backend, but for now they are exposed as HTTP endpoints for simplicity and cost of implementation.
 * Also, these jobs should be idempotent and safe to run multiple times, as they may be retried on failure.
 * They should also be fast and not block the main thread, as they may be called in parallel.
 * Also, they should not throw errors that would cause the cron job to fail, as this would prevent other jobs from running. Instead, they should log errors and continue.
 */

const MIN = 60_000

// The gaps are slightly shorter than the interval, so a caller that is a few seconds early still runs
const SEND_NOTIFICATIONS: JobSpec = { name: 'send-notifications', minGapMs: 50_000, maxRuntimeMs: 10 * MIN }
const GENERATE_INSTANCES: JobSpec = { name: 'generate-instances', minGapMs: 59 * MIN, maxRuntimeMs: 10 * MIN }

const toBody = (job: string, outcome: RunOutcome<Record<string, unknown>>) =>
  outcome.ran
    ? { job, ran: true, result: outcome.result }
    : { job, ran: false, reason: outcome.reason, nextRunAt: outcome.nextRunAt?.toISOString() ?? null }

export class JobsController {
  constructor(
    private readonly tasksRepo: TasksRepository,
    private readonly lifecycle: TaskLifecycleService,
    private readonly dispatcher: NotificationDispatcher,
    private readonly runner: JobRunner,
  ) {}

  generateInstances = async (_req: Request, _res: Response) => {
    const outcome = await this.runner.run(GENERATE_INSTANCES, () =>
      generateInstancesJob(this.tasksRepo, this.lifecycle),
    )
    return okResponse([toBody(GENERATE_INSTANCES.name, outcome)])
  }

  sendNotifications = async (_req: Request, _res: Response) => {
    const outcome = await this.runner.run(SEND_NOTIFICATIONS, () => sendNotificationsJob(this.dispatcher))
    return okResponse([toBody(SEND_NOTIFICATIONS.name, outcome)])
  }

  status = async (_req: Request, _res: Response) => {
    return okResponse([{ jobs: await this.runner.status() }])
  }
}
