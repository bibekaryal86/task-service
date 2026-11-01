import type { Request, Response } from 'express'
import {
  TaskInstanceIdParamSchema,
  TaskInstanceItemParamsSchema,
  TasksCompletedBySchema,
  TasksNotesSchema,
} from 'task-service-common'

import { toTaskInstanceItemDTO, toTaskInstanceItemDTOs } from '@/api/taskInstances/taskInstanceItems.mapper'
import type { TaskInstanceItemsService } from '@/api/taskInstances/taskInstanceItems.service'
import { NotFoundError } from '@/errors'
import { type AuthedRequest, getActorId } from '@/lib/actor'
import { okResponse } from '@/lib/requestResponse'

export class TaskInstanceItemsController {
  constructor(private readonly service: TaskInstanceItemsService) {}

  readTaskInstanceItems = async (req: Request, _res: Response) => {
    const { taskInstanceId } = TaskInstanceIdParamSchema.parse(req.params)
    const items = await this.service.readItems(taskInstanceId)
    if (!items) throw new NotFoundError(`Task instance not found for id ${taskInstanceId}`)
    return okResponse(toTaskInstanceItemDTOs(items))
  }

  completeTaskInstanceItem = async (req: AuthedRequest, _res: Response) => {
    const { taskInstanceId, itemId } = TaskInstanceItemParamsSchema.parse(req.params)
    const { completedBy } = TasksCompletedBySchema.parse(req.body)

    const item = await this.service.completeItem(taskInstanceId, itemId, BigInt(completedBy), getActorId(req))
    if (!item)
      throw new NotFoundError(`Task instance item not found for task instance ${taskInstanceId} and id ${itemId}`)

    return okResponse([toTaskInstanceItemDTO(item, [], [], null)], { crud: { updatedRowsCount: 1 } })
  }

  reopenTaskInstanceItem = async (req: AuthedRequest, _res: Response) => {
    const { taskInstanceId, itemId } = TaskInstanceItemParamsSchema.parse(req.params)

    const item = await this.service.reopenItem(taskInstanceId, itemId, getActorId(req))
    if (!item)
      throw new NotFoundError(`Task instance item not found for task instance ${taskInstanceId} and id ${itemId}`)

    return okResponse([toTaskInstanceItemDTO(item, [], [], null)], { crud: { updatedRowsCount: 1 } })
  }

  updateTaskInstanceItemNotes = async (req: AuthedRequest, _res: Response) => {
    const { taskInstanceId, itemId } = TaskInstanceItemParamsSchema.parse(req.params)
    const { notes } = TasksNotesSchema.parse(req.body)

    const item = await this.service.updateNotes(taskInstanceId, itemId, notes, getActorId(req))
    if (!item)
      throw new NotFoundError(`Task instance item not found for task instance ${taskInstanceId} and id ${itemId}`)

    return okResponse([toTaskInstanceItemDTO(item, [], [], null)], { crud: { updatedRowsCount: 1 } })
  }
}
