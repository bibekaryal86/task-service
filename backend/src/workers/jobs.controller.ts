import type { Request, Response } from 'express'

import type { TasksRepository } from '@/api/tasks/tasks.repository'
import type { TaskLifecycleService } from '@/domain/taskLifecycle.service'
import { okResponse } from '@/lib/requestResponse'
import type { NotificationDispatcher } from '@/notifications/dispatcher'
import { generateInstancesJob } from '@/workers/jobs/generateInstances'
import { sendNotificationsJob } from '@/workers/jobs/sendNotifications'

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
