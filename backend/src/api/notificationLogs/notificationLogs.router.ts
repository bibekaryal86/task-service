import { Router } from 'express'
import { permissions } from 'task-service-common'

import { NotificationLogsController } from '@/api/notificationLogs/notificationLogs.controller'
import { NotificationLogsRepository } from '@/api/notificationLogs/notificationLogs.repository'
import { NotificationLogsService } from '@/api/notificationLogs/notificationLogs.service'
import { handleRoute } from '@/lib/requestResponse'
import { requirePermission } from '@/middleware/security'

const notificationLogsRepository = new NotificationLogsRepository()
const notificationLogsService = new NotificationLogsService(notificationLogsRepository)
const notificationLogsController = new NotificationLogsController(notificationLogsService)

export const notificationLogsRouterV1 = Router()

notificationLogsRouterV1.get(
  '/',
  requirePermission(permissions.notificationLogs.read),
  handleRoute(notificationLogsController.readLogs),
)
