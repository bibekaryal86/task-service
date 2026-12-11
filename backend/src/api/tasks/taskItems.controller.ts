import type { Request, Response } from 'express'
import {
  TaskIdParamSchema,
  TaskItemCreateSchema,
  TaskItemParamsSchema,
  TaskItemUpdateSchema,
} from 'task-service-common'

import { toTaskItemDTO, toTaskItemDTOs } from '@/api/tasks/taskItems.mapper'
import type { TaskItemsService } from '@/api/tasks/taskItems.service'
import { NotFoundError } from '@/errors'
import { type AuthedRequest, getActorId } from '@/lib/actor'
import { listProfiles } from '@/lib/authsvc'
import { okResponse } from '@/lib/requestResponse'

export class TaskItemsController {
  constructor(private readonly taskItemsService: TaskItemsService) {}

  createTaskItem = async (req: AuthedRequest, _res: Response) => {
    const { taskId } = TaskIdParamSchema.parse(req.params)
    const dto = TaskItemCreateSchema.parse(req.body)

    const item = await this.taskItemsService.createItem(
      taskId,
      {
        title: dto.title.trim().toUpperCase(),
        description: dto.description ? dto.description.trim().toUpperCase() : '',
        position: dto.position,
        isActive: dto.isActive,
      },
      getActorId(req),
    )

    if (!item) throw new NotFoundError(`Task not found for id ${taskId}`)
    return okResponse([toTaskItemDTO(item)], { crud: { insertedRowsCount: 1 } })
  }

  readTaskItems = async (req: Request, _res: Response) => {
    const { taskId } = TaskIdParamSchema.parse(req.params)
    const [items, profiles] = await Promise.all([this.taskItemsService.readItems(taskId), listProfiles()])
    if (!items) throw new NotFoundError(`Task not found for id ${taskId}`)
    return okResponse(toTaskItemDTOs(items, profiles))
  }

  updateTaskItem = async (req: AuthedRequest, _res: Response) => {
    const { taskId, itemId } = TaskItemParamsSchema.parse(req.params)
    const dto = TaskItemUpdateSchema.parse(req.body)

    const item = await this.taskItemsService.updateItem(
      taskId,
      itemId,
      {
        ...(dto.title !== undefined && { title: dto.title.trim().toUpperCase() }),
        ...(dto.description !== undefined && { description: dto.description.trim().toUpperCase() }),
        ...(dto.position !== undefined && { position: dto.position }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      },
      getActorId(req),
    )

    if (!item) throw new NotFoundError(`Task item not found for taskId ${taskId} and id ${itemId}`)
    return okResponse([toTaskItemDTO(item)], { crud: { updatedRowsCount: 1 } })
  }

  deleteTaskItem = async (req: AuthedRequest, _res: Response) => {
    const { taskId, itemId } = TaskItemParamsSchema.parse(req.params)
    const deleted = await this.taskItemsService.deleteItem(taskId, itemId, getActorId(req))
    if (!deleted) throw new NotFoundError(`Task item not found for taskId ${taskId} and id ${itemId}`)

    return okResponse([], { crud: { deletedRowsCount: 1 } })
  }
}
