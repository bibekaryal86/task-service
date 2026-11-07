import { Router } from 'express'

import { JobsController } from '@/api/jobs/jobs.controller'
import { TasksRepository } from '@/api/tasks/tasks.repository'
import { createTaskLifecycle } from '@/domain'
import { handleRoute } from '@/lib/requestResponse'
import { NotificationDispatchRepository } from '@/notifications/dispatch.repository'
import { NotificationDispatcher } from '@/notifications/dispatcher'
import { createEmailSender } from '@/notifications/emailSender'
import { JobRunner } from '@/workers/job.runner'

const jobsController = new JobsController(
  new TasksRepository(),
  createTaskLifecycle(),
  new NotificationDispatcher(new NotificationDispatchRepository(), createEmailSender()),
  new JobRunner(),
)

export const jobsRouter = Router()

jobsRouter.get('/generate-instances', handleRoute(jobsController.generateInstances))
jobsRouter.get('/send-notifications', handleRoute(jobsController.sendNotifications))
jobsRouter.get('/status', handleRoute(jobsController.status))
