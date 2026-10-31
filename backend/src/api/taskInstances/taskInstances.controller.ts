import type { Request, Response } from 'express'
import {
  IdParamSchema,
  IncludeHistorySchema,
  IncludeTaskItemsSchema,
  TaskInstanceCreateSchema,
  TaskInstanceQuerySchema,
  TaskInstanceUpdateSchema,
  TasksCompletedBySchema,
} from 'task-service-common'

import { toTaskInstanceDTO, toTaskInstanceDTOs, toTaskInstanceFilter } from '@/api/taskInstances/taskInstances.mapper'
import type { TaskInstancesService } from '@/api/taskInstances/taskInstances.service'
import { getActorId } from '@/lib/actor'
import { listProfiles } from '@/lib/auth'
import { failResponse, okResponse } from '@/lib/requestResponse'

export class TaskInstancesController {
  constructor(private readonly service: TaskInstancesService) {}

  createTaskInstance = async (req: Request, _res: Response) => {
    const dto = TaskInstanceCreateSchema.parse(req.body)

    const result = await this.service.createTaskInstance(
      BigInt(dto.taskId),
      {
        dueDate: new Date(dto.dueDate),
        notes: dto.notes ?? null,
        ...(dto.assignedTo !== undefined && { assignedTo: BigInt(dto.assignedTo) }),
      },
      getActorId(req),
    )
    if (!result) return failResponse('Task not found...')

    return okResponse([toTaskInstanceDTO(result.instance, [], [], result.items, null)], {
      crud: { insertedRowsCount: 1 + result.items.length },
    })
  }

  readTaskInstances = async (req: Request, _res: Response) => {
    const { page, limit, ...filter } = TaskInstanceQuerySchema.parse(req.query)
    const { content, pagination } = await this.service.readTaskInstances(page, limit, toTaskInstanceFilter(filter))
    return okResponse(toTaskInstanceDTOs(content), { page: pagination })
  }

  readTaskInstance = async (req: Request, _res: Response) => {
    const { id } = IdParamSchema.parse(req.params)
    const { includeItems, includeHistory } = IncludeTaskItemsSchema.extend(IncludeHistorySchema.shape).parse(req.query)

    const result = await this.service.readTaskInstance(id, includeItems, includeHistory)
    if (!result || !result.instance) return failResponse('Task instance not found...')
    // TODO throw not found error instead of fail response
    const profiles = await listProfiles()
    const task = await this.service.readTask(result.instance.taskId)

    return okResponse([toTaskInstanceDTO(result.instance, result.history, profiles, result.items, task)])
  }

  updateTaskInstance = async (req: Request, _res: Response) => {
    const { id } = IdParamSchema.parse(req.params)
    const dto = TaskInstanceUpdateSchema.parse(req.body)

    const instance = await this.service.updateInstance(
      id,
      {
        ...(dto.dueDate !== undefined && { dueDate: new Date(dto.dueDate) }),
        ...(dto.assignedTo !== undefined && { assignedTo: BigInt(dto.assignedTo) }),
        ...(dto.notes !== undefined && { notes: dto.notes }),
      },
      getActorId(req),
    )
    if (!instance) return failResponse('Task instance not found...')

    return okResponse([toTaskInstanceDTO(instance, [], [], [], null)], { crud: { updatedRowsCount: 1 } })
  }

  completeTaskInstance = async (req: Request, _res: Response) => {
    const { id } = IdParamSchema.parse(req.params)
    const { completedBy } = TasksCompletedBySchema.parse(req.body)

    const instance = await this.service.completeInstance(id, BigInt(completedBy), getActorId(req))
    if (!instance) return failResponse('Task instance not found...')

    return okResponse([toTaskInstanceDTO(instance, [], [], [], null)], { crud: { updatedRowsCount: 1 } })
  }

  skipTaskInstance = async (req: Request, _res: Response) => {
    const { id } = IdParamSchema.parse(req.params)
    const instance = await this.service.skipInstance(id, getActorId(req))
    if (!instance) return failResponse('Task instance not found...')

    return okResponse([toTaskInstanceDTO(instance, [], [], [], null)], { crud: { updatedRowsCount: 1 } })
  }

  reopenTaskInstance = async (req: Request, _res: Response) => {
    const { id } = IdParamSchema.parse(req.params)
    const instance = await this.service.reopenInstance(id, getActorId(req))
    if (!instance) return failResponse('Task instance not found...')

    return okResponse([toTaskInstanceDTO(instance, [], [], [], null)], { crud: { updatedRowsCount: 1 } })
  }

  deleteTaskInstance = async (req: Request, _res: Response) => {
    const { id } = IdParamSchema.parse(req.params)
    const deleted = await this.service.deleteInstance(id, getActorId(req))
    if (!deleted) return failResponse('Task instance not found...')

    return okResponse([], { crud: { deletedRowsCount: 1 } })
  }
}
