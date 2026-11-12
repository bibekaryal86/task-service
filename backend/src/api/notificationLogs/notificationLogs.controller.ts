import type { Request, Response } from 'express'
import { NotificationLogsQuerySchema } from 'task-service-common'

import { toNotificationLogDTOs, toNotificationLogFilter } from '@/api/notificationLogs/notificationLogs.mapper'
import type { NotificationLogsService } from '@/api/notificationLogs/notificationLogs.service'
import { okResponse } from '@/lib/requestResponse'

export class NotificationLogsController {
  constructor(private readonly service: NotificationLogsService) {}

  readLogs = async (req: Request, _res: Response) => {
    const { page, limit, ...filter } = NotificationLogsQuerySchema.parse(req.query)
    const result = await this.service.readLogs(page, limit, toNotificationLogFilter(filter))
    return okResponse(toNotificationLogDTOs(result.content), { page: result.pagination })
  }
}
