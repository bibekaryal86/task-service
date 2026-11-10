import type { Request, Response } from 'express'

import { toJobRunOutcomeDTO, toJobRunStatusDTOs } from '@/api/jobs/jobs.mapper'
import type { JobSpec } from '@/api/jobs/jobs.types'
import type { NotificationLogsRepository } from '@/api/notificationLogs/notificationLogs.repository'
import type { TasksRepository } from '@/api/tasks/tasks.repository'
import { env } from '@/config/env'
import type { AuditLogsRepository } from '@/database/repository/audit'
import type { TaskLifecycleService } from '@/domain/taskLifecycle.service'
import { okResponse } from '@/lib/requestResponse'
import type { NotificationDispatcher } from '@/notifications/dispatcher'
import { JobRunner } from '@/workers/job.runner'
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

export class JobsController {
  constructor(
    private readonly tasksRepo: TasksRepository,
    private readonly lifecycle: TaskLifecycleService,
    private readonly dispatcher: NotificationDispatcher,
    private readonly runner: JobRunner,
    private readonly auditRepo: AuditLogsRepository,
    private readonly notificationLogsRepo: NotificationLogsRepository,
  ) {}

  generateInstances = async (_req: Request, _res: Response) => {
    const outcome = await this.runner.run(GENERATE_INSTANCES, () =>
      generateInstancesJob(this.tasksRepo, this.lifecycle),
    )
    return okResponse([toJobRunOutcomeDTO(outcome)])
  }

  sendNotifications = async (_req: Request, _res: Response) => {
    const outcome = await this.runner.run(SEND_NOTIFICATIONS, () => sendNotificationsJob(this.dispatcher))
    return okResponse([toJobRunOutcomeDTO(outcome)])
  }

  status = async (_req: Request, _res: Response) => {
    const jobRuns = await this.runner.jobRunStatus()
    return okResponse(toJobRunStatusDTOs(jobRuns))
  }

  // added for cost savings on DB instances to use them for free
  cleanup = async (_req: Request, _res: Response) => {
    const daysToKeep = env.audit.daysToKeep
    const auditDeleted = await this.auditRepo.cleanup(daysToKeep)
    const notificationLogsDeleted = await this.notificationLogsRepo.cleanup(daysToKeep)
    const deletedRowsCount = auditDeleted + notificationLogsDeleted
    return okResponse([], { crud: { deletedRowsCount } })
  }
}
