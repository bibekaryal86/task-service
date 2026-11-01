import { Router } from 'express'

import { membersRouterV1 } from '@/api/members/members.router'
import { notificationLogsRouterV1 } from '@/api/notificationLogs/notificationLogs.router'
import { taskInstancesRouterV1 } from '@/api/taskInstances/taskInstances.router'
import { tasksRouterV1 } from '@/api/tasks/tasks.router'

/** Everything mounted here is served under /api/v1 */
export const v1Router = Router()
v1Router.use('/members', membersRouterV1)
v1Router.use('/tasks', tasksRouterV1)
v1Router.use('/taskInstances', taskInstancesRouterV1)
v1Router.use('/notificationLogs', notificationLogsRouterV1)

// TODO no need for separate routers for each resource, just group them by resource type and mount them here.
