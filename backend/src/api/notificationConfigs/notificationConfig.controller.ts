import type { Request, Response } from 'express'
import {
  NotificationConfigCreateSchema,
  NotificationConfigParamsSchema,
  NotificationConfigUpdateSchema,
  TaskIdParamSchema,
} from 'task-service-common'

import { toNotificationConfigDTO, toNotificationConfigDTOs } from '@/api/notificationConfigs/notificationConfigs.mapper'
import type { NotificationConfigsService } from '@/api/notificationConfigs/notificationConfigs.service'
import { NotFoundError } from '@/errors'
import { type AuthedRequest, getActorId } from '@/lib/actor'
import { okResponse } from '@/lib/requestResponse'

export class NotificationConfigsController {
  constructor(private readonly service: NotificationConfigsService) {}

  createConfig = async (req: AuthedRequest, _res: Response) => {
    const { taskId } = TaskIdParamSchema.parse(req.params)
    const dto = NotificationConfigCreateSchema.parse(req.body)

    const config = await this.service.createConfig(
      taskId,
      { leadTime: dto.leadTime, sendTime: dto.sendTime, isActive: dto.isActive },
      getActorId(req),
    )
    if (!config) throw new NotFoundError(`Task not found with id ${taskId}`)

    return okResponse([toNotificationConfigDTO(config, [], [], null)], { crud: { insertedRowsCount: 1 } })
  }

  readConfigs = async (req: Request, _res: Response) => {
    const { taskId } = TaskIdParamSchema.parse(req.params)
    const configs = await this.service.readConfigs(taskId)
    if (!configs) throw new NotFoundError(`Task not found with id ${taskId}`)
    return okResponse(toNotificationConfigDTOs(configs))
  }

  updateConfig = async (req: AuthedRequest, _res: Response) => {
    const { taskId, configId } = NotificationConfigParamsSchema.parse(req.params)
    const dto = NotificationConfigUpdateSchema.parse(req.body)

    const config = await this.service.updateConfig(
      taskId,
      configId,
      {
        ...(dto.leadTime !== undefined && { leadTime: dto.leadTime }),
        ...(dto.sendTime !== undefined && { sendTime: dto.sendTime }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      },
      getActorId(req),
    )
    if (!config) throw new NotFoundError(`Notification config not found with id ${configId} for task ${taskId}`)

    return okResponse([toNotificationConfigDTO(config, [], [], null)], { crud: { updatedRowsCount: 1 } })
  }

  deleteConfig = async (req: AuthedRequest, _res: Response) => {
    const { taskId, configId } = NotificationConfigParamsSchema.parse(req.params)
    const deleted = await this.service.deleteConfig(taskId, configId, getActorId(req))
    if (!deleted) throw new NotFoundError(`Notification config not found with id ${configId} for task ${taskId}`)
    return okResponse([], { crud: { deletedRowsCount: 1 } })
  }
}
