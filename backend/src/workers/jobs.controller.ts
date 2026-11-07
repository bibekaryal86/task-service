import type { Request, Response } from 'express'

import type { TasksRepository } from '@/api/tasks/tasks.repository'
import type { TaskLifecycleService } from '@/domain/taskLifecycle.service'
import { okResponse } from '@/lib/requestResponse'
import type { NotificationDispatcher } from '@/notifications/dispatcher'
import { generateInstancesJob } from '@/workers/jobs/generateInstances'
import { sendNotificationsJob } from '@/workers/jobs/sendNotifications'

/**
 * Controller for worker jobs. These are not exposed to the public API, but are called by cron jobs or other internal processes.
 * Ideally these should have been a scheduled job in the backend, but for now they are exposed as HTTP endpoints for simplicity and cost of implementation.
 * Also, these jobs should be idempotent and safe to run multiple times, as they may be retried on failure.
 * They should also be fast and not block the main thread, as they may be called in parallel.
 * Also, they should not throw errors that would cause the cron job to fail, as this would prevent other jobs from running. Instead, they should log errors and continue.
 */
export class JobsController {
  constructor(
    private readonly tasksRepo: TasksRepository,
    private readonly lifecycle: TaskLifecycleService,
    private readonly dispatcher: NotificationDispatcher,
  ) {}

  generateInstances = async (_req: Request, _res: Response) => {
    return okResponse([await generateInstancesJob(this.tasksRepo, this.lifecycle)])
  }

  sendNotifications = async (_req: Request, _res: Response) => {
    return okResponse([await sendNotificationsJob(this.dispatcher)])
  }
}
