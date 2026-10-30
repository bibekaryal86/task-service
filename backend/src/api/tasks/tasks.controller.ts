import type { Request, Response } from 'express'
import {
  IdParamSchema,
  IncludeHistorySchema,
  IncludeTaskItemsSchema,
  PaginationQuerySchema,
  TaskCreateSchema,
  TaskUpdateSchema,
} from 'task-service-common'

import { toTaskCreate, toTaskDTO, toTaskDTOs, toTaskUpdate } from '@/api/tasks/tasks.mapper'
import type { TasksService } from '@/api/tasks/tasks.service'
import { getActorId } from '@/lib/actor'
import { listProfiles } from '@/lib/auth'
import { failResponse, okResponse } from '@/lib/requestResponse'

export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  createTask = async (req: Request, _res: Response) => {
    const dto = TaskCreateSchema.parse(req.body)
    const task = await this.tasksService.createTask(toTaskCreate(dto), getActorId(req))
    return okResponse([toTaskDTO(task, [], [], [])], { crud: { insertedRowsCount: 1 } })
  }

  readTasks = async (req: Request, _res: Response) => {
    const { page, limit } = PaginationQuerySchema.parse(req.query)
    const { content, pagination } = await this.tasksService.readTasks(page, limit)
    return okResponse(toTaskDTOs(content), { page: pagination })
  }

  readTask = async (req: Request, _res: Response) => {
    const { id } = IdParamSchema.parse(req.params)
    const { includeItems, includeHistory } = IncludeTaskItemsSchema.extend(IncludeHistorySchema.shape).parse(req.query)

    const [result, profiles] = await Promise.all([
      this.tasksService.readTask(id, includeItems, includeHistory),
      listProfiles(),
    ])
    if (!result || !result.task) return failResponse('Task not found...')
    return okResponse([toTaskDTO(result.task, result.items || [], result.history, profiles)], {})
  }

  updateTask = async (req: Request, _res: Response) => {
    const { id } = IdParamSchema.parse(req.params)
    const dto = TaskUpdateSchema.parse(req.body)
    const task = await this.tasksService.updateTask(id, toTaskUpdate(dto), getActorId(req))
    if (!task) return failResponse('Task not found...')
    return okResponse([toTaskDTO(task, [], [], [])], { crud: { updatedRowsCount: 1 } })
  }

  deleteTask = async (req: Request, _res: Response) => {
    const { id } = IdParamSchema.parse(req.params)
    const deleted = await this.tasksService.deleteTask(id, getActorId(req))
    if (!deleted) return failResponse('Task not found...')

    return okResponse([], { crud: { deletedRowsCount: 1 } })
  }
}
