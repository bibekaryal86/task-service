import type { Request, Response } from 'express'
import {
  IdParamSchema,
  PaginationQuerySchema,
  TaskCreateSchema,
  TaskQuerySchema,
  TaskUpdateSchema,
} from 'task-service-common'

import { toTaskCreate, toTaskDTO, toTaskDTOs, toTaskUpdate } from '@/api/tasks/tasks.mapper'
import type { TasksService } from '@/api/tasks/tasks.service'
import type { TaskLifecycleService } from '@/domain/taskLifecycle.service'
import { NotFoundError } from '@/errors'
import { type AuthedRequest, getActorId } from '@/lib/actor'
import { listProfiles } from '@/lib/authsvc'
import { okResponse } from '@/lib/requestResponse'

export class TasksController {
  constructor(
    private readonly tasksService: TasksService,
    private readonly taskLifecycleService: TaskLifecycleService,
  ) {}

  createTask = async (req: AuthedRequest, _res: Response) => {
    const dto = TaskCreateSchema.parse(req.body)
    const result = await this.taskLifecycleService.createTask(toTaskCreate(dto), {
      actorId: getActorId(req),
      email: req.auth?.profile.email ?? null,
    })

    return okResponse(
      [toTaskDTO(result.task, result.instances, result.items, [], await listProfiles(), result.notificationConfigs)],
      {
        crud: {
          insertedRowsCount:
            1 +
            result.items.length +
            result.notificationConfigs.length +
            result.instances.length +
            result.instanceItemsCount,
        },
      },
    )
  }

  readTasks = async (req: Request, _res: Response) => {
    const { page, limit } = PaginationQuerySchema.parse(req.query)
    const { content, pagination } = await this.tasksService.readTasks(page, limit)
    return okResponse(toTaskDTOs(content), { page: pagination })
  }

  readTask = async (req: Request, _res: Response) => {
    const { id } = IdParamSchema.parse(req.params)
    const { includeInstances, includeItems, includeHistory, includeConfigs } = TaskQuerySchema.parse(req.query)

    const [result, profiles] = await Promise.all([
      this.tasksService.readTask(id, includeInstances, includeItems, includeHistory, includeConfigs),
      listProfiles(),
    ])
    if (!result || !result.task) throw new NotFoundError(`Task not found for id ${id}`)
    return okResponse(
      [toTaskDTO(result.task, result.instances, result.items, result.history, profiles, result.configs)],
      {},
    )
  }

  updateTask = async (req: AuthedRequest, _res: Response) => {
    const { id } = IdParamSchema.parse(req.params)
    const dto = TaskUpdateSchema.parse(req.body)
    const task = await this.taskLifecycleService.updateTask(id, toTaskUpdate(dto), getActorId(req))
    if (!task) throw new NotFoundError(`Task not found for id ${id}`)
    return okResponse([toTaskDTO(task)], { crud: { updatedRowsCount: 1 } })
  }

  deleteTask = async (req: AuthedRequest, _res: Response) => {
    const { id } = IdParamSchema.parse(req.params)
    const deleted = await this.tasksService.deleteTask(id, getActorId(req))
    if (!deleted) throw new NotFoundError(`Task not found for id ${id}`)

    return okResponse([], { crud: { deletedRowsCount: 1 } })
  }
}
