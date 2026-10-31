import type { Request, Response } from 'express'
import {
  TaskInstanceIdParamSchema,
  TaskInstanceItemParamsSchema,
  TasksCompletedBySchema,
  TasksNotesSchema,
} from 'task-service-common'

import { toTaskInstanceItemDTO, toTaskInstanceItemDTOs } from '@/api/taskInstances/taskInstanceItems.mapper'
import type { TaskInstanceItemsService } from '@/api/taskInstances/taskInstanceTypes.service'
import { getActorId } from '@/lib/actor'
import { failResponse, okResponse } from '@/lib/requestResponse'

export class TaskInstanceItemsController {
  constructor(private readonly service: TaskInstanceItemsService) {}

  readTaskInstanceItems = async (req: Request, _res: Response) => {
    const { taskInstanceId } = TaskInstanceIdParamSchema.parse(req.params)
    const items = await this.service.readItems(taskInstanceId)
    if (!items) return failResponse('Task instance not found...')
    return okResponse(toTaskInstanceItemDTOs(items))
  }

  completeTaskInstanceItem = async (req: Request, _res: Response) => {
    const { taskInstanceId, itemId } = TaskInstanceItemParamsSchema.parse(req.params)
    const { completedBy } = TasksCompletedBySchema.parse(req.body)

    const item = await this.service.completeItem(taskInstanceId, itemId, BigInt(completedBy), getActorId(req))
    if (!item) return failResponse('Task instance item not found')

    return okResponse([toTaskInstanceItemDTO(item, [], [], null)], { crud: { updatedRowsCount: 1 } })
  }

  reopenTaskInstanceItem = async (req: Request, _res: Response) => {
    const { taskInstanceId, itemId } = TaskInstanceItemParamsSchema.parse(req.params)

    const item = await this.service.reopenItem(taskInstanceId, itemId, getActorId(req))
    if (!item) return failResponse('Task instance item not found')

    return okResponse([toTaskInstanceItemDTO(item, [], [], null)], { crud: { updatedRowsCount: 1 } })
  }

  updateTaskInstanceItemNotes = async (req: Request, _res: Response) => {
    const { taskInstanceId, itemId } = TaskInstanceItemParamsSchema.parse(req.params)
    const { notes } = TasksNotesSchema.parse(req.body)

    const item = await this.service.updateNotes(taskInstanceId, itemId, notes, getActorId(req))
    if (!item) return failResponse('Task instance item not found')

    return okResponse([toTaskInstanceItemDTO(item, [], [], null)], { crud: { updatedRowsCount: 1 } })
  }
}
