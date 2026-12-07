import type { Request, Response } from 'express'
import {
  IdParamSchema,
  permissions,
  TaskCreateSchema,
  TaskQuerySchema,
  TasksQuerySchema,
  TaskUpdateSchema,
} from 'task-service-common'

import { toTaskCreate, toTaskDTO, toTaskDTOs, toTaskFilter, toTaskUpdate } from '@/api/tasks/tasks.mapper'
import type { TasksService } from '@/api/tasks/tasks.service'
import type { TaskLifecycleService } from '@/domain/taskLifecycle.service'
import { NotFoundError } from '@/errors'
import { type AuthedRequest, getActorId } from '@/lib/actor'
import { listProfiles } from '@/lib/authsvc'
import { checkPermission } from '@/lib/permission'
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
    const profiles = await listProfiles()

    return okResponse(
      [toTaskDTO(result.task, profiles, result.instances, result.items, [], result.notificationConfigs)],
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
    const { page, limit, ...filters } = TasksQuerySchema.parse(req.query)

    const [{ content, pagination }, profiles] = await Promise.all([
      this.tasksService.readTasks(page, limit, { ...toTaskFilter(filters) }),
      listProfiles(),
    ])
    return okResponse(toTaskDTOs(content, profiles), { page: pagination })
  }

  readTask = async (req: Request, _res: Response) => {
    const { id } = IdParamSchema.parse(req.params)
    const { includeInstances, includeItems, includeConfigs, includeHistory, historyPage, historyLimit } =
      TaskQuerySchema.parse(req.query)

    const canIncludeInstances = includeInstances ? checkPermission(req, false, permissions.taskInstances.read) : false
    const canIncludeItems = includeItems ? checkPermission(req, false, permissions.taskItems.read) : false
    const canIncludeConfigs = includeConfigs ? checkPermission(req, false, permissions.notificationConfigs.read) : false
    const canIncludeHistory = includeHistory ? checkPermission(req, false, permissions.tasks.audit) : false
    const historyQuery = canIncludeHistory ? { includeHistory, historyPage, historyLimit } : null

    const [result, profiles] = await Promise.all([
      this.tasksService.readTask(id, canIncludeInstances, canIncludeItems, canIncludeConfigs, historyQuery),
      listProfiles(),
    ])
    if (!result || !result.task) throw new NotFoundError(`Task not found for id ${id}`)
    return okResponse(
      [toTaskDTO(result.task, profiles, result.instances, result.items, result.history, result.configs)],
      {},
    )
  }

  readTaskAreas = async (_req: Request, _res: Response) => {
    const areas = await this.tasksService.readTaskAreas()
    return okResponse(areas, {})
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
