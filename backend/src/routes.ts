import { Router } from 'express'

import { membersRouterV1 } from '@/api/members/members.router'
import { notificationLogsRouterV1 } from '@/api/notificationLogs/notificationLogs.router'
import { taskInstancesRouterV1 } from '@/api/taskInstances/taskInstances.router'
import { tasksRouterV1 } from '@/api/tasks/tasks.router'
import { jobsRouter } from '@/workers/jobs.router'

/** Everything mounted here is served under /api/v1 */
export const v1Router = Router()
v1Router.use('/members', membersRouterV1)
v1Router.use('/tasks', tasksRouterV1)
v1Router.use('/task-instances', taskInstancesRouterV1)
v1Router.use('/notification-logs', notificationLogsRouterV1)

/** Everything mounted here is served under /jobs */
export const workerRouter = Router()
workerRouter.use('/', jobsRouter)
