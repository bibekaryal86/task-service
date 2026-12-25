import type { Request, Response } from 'express'
import {
  IdParamSchema,
  permissions,
  TaskInstanceCompleteSchema,
  TaskInstanceCreateSchema,
  TaskInstanceNotifySchema,
  TaskInstanceQuerySchema,
  TaskInstancesQuerySchema,
  TaskInstanceUpdateSchema,
} from 'task-service-common'

import type { MembersService } from '@/api/members/members.service'
import { toTaskInstanceDTO, toTaskInstanceDTOs, toTaskInstanceFilter } from '@/api/taskInstances/taskInstances.mapper'
import type { TaskInstancesService } from '@/api/taskInstances/taskInstances.service'
import { NotFoundError } from '@/errors'
import { type AuthedRequest, getActorId, getMember } from '@/lib/actor'
import { listProfiles } from '@/lib/authsvc'
import { checkPermission } from '@/lib/permission'
import { okResponse } from '@/lib/requestResponse'
import type { ManualNotificationService } from '@/notifications/manual'

export class TaskInstancesController {
  constructor(
    private readonly service: TaskInstancesService,
    private readonly membersService: MembersService,
    private readonly manualNotifyService: ManualNotificationService,
  ) {}

  createTaskInstance = async (req: AuthedRequest, _res: Response) => {
    const dto = TaskInstanceCreateSchema.parse(req.body)

    const result = await this.service.createTaskInstance(
      BigInt(dto.taskId),
      {
        dueDate: new Date(dto.dueDate),
        notes: dto.notes ? dto.notes.trim().toUpperCase() : '',
        ...(dto.assignedTo !== undefined && { assignedTo: BigInt(dto.assignedTo) }),
      },
      getActorId(req),
    )
    if (!result) throw new NotFoundError(`Task not found for id ${dto.taskId}`)

    return okResponse([toTaskInstanceDTO(result.instance, [], [], result.items)], {
      crud: { insertedRowsCount: 1 + result.items.length },
    })
  }

  readTaskInstances = async (req: Request, _res: Response) => {
    const { page, limit, ...filters } = TaskInstancesQuerySchema.parse(req.query)

    const [{ content, pagination }, profiles] = await Promise.all([
      this.service.readTaskInstances(page, limit, {
        ...toTaskInstanceFilter(filters),
      }),
      listProfiles(),
    ])

    if (content.length === 0) {
      // return here, no need for further logic
      return okResponse([], { page: pagination })
    }

    const taskInstanceIds = content.map((taskInstance) => taskInstance.id)
    const taskIds = content.map((taskInstance) => taskInstance.taskId)
    const canIncludeItems = checkPermission(req, false, permissions.taskInstanceItems.read)
    const canIncludeTasks = checkPermission(req, false, permissions.tasks.read)

    const items = canIncludeItems ? await this.service.readTaskInstanceItems(taskInstanceIds) : []
    const tasks = canIncludeTasks ? await this.service.readTasks(taskIds) : []

    return okResponse(toTaskInstanceDTOs(content, profiles, items, tasks), { page: pagination })
  }

  readTaskInstance = async (req: Request, _res: Response) => {
    const { id } = IdParamSchema.parse(req.params)
    const { includeItems, includeHistory, historyPage, historyLimit, includePrevInstances } =
      TaskInstanceQuerySchema.parse(req.query)
    const canIncludeItems = includeItems ? checkPermission(req, false, permissions.taskInstanceItems.read) : false
    const canIncludeHistory = includeHistory ? checkPermission(req, false, permissions.taskInstances.audit) : false
    const historyQuery = canIncludeHistory ? { includeHistory, historyPage, historyLimit } : null

    const result = await this.service.readTaskInstance(id, canIncludeItems, historyQuery)
    if (!result || !result.instance) throw new NotFoundError(`Task instance not found for id ${id}`)
    const profiles = await listProfiles()

    const canIncludeTask = checkPermission(req, false, permissions.tasks.read)
    const task = canIncludeTask ? await this.service.readTask(result.instance.taskId) : null
    const prevInstances = includePrevInstances ? await this.service.readByTask(result.instance.taskId, false, true) : []
    const prevInstancesDto = toTaskInstanceDTOs(prevInstances, profiles)

    return okResponse([
      toTaskInstanceDTO(result.instance, profiles, result.history, result.items, task, prevInstancesDto),
    ])
  }

  updateTaskInstance = async (req: AuthedRequest, _res: Response) => {
    const { id } = IdParamSchema.parse(req.params)
    const dto = TaskInstanceUpdateSchema.parse(req.body)

    const instance = await this.service.updateInstance(
      id,
      {
        ...(dto.dueDate !== undefined && { dueDate: new Date(dto.dueDate) }),
        ...(dto.assignedTo !== undefined && { assignedTo: BigInt(dto.assignedTo) }),
        ...(dto.notes !== undefined && { notes: dto.notes.trim().toUpperCase() }),
      },
      getActorId(req),
    )
    if (!instance) throw new NotFoundError(`Task instance not found for id ${id}`)

    return okResponse([toTaskInstanceDTO(instance)], { crud: { updatedRowsCount: 1 } })
  }

  completeTaskInstance = async (req: AuthedRequest, _res: Response) => {
    const { id } = IdParamSchema.parse(req.params)
    const { completeAllItems, completedAt, completedBy } = TaskInstanceCompleteSchema.parse(req.body ?? {})
    const member = getMember(req, await this.membersService.readAllMembers())
    const completedById = completedBy ? BigInt(completedBy) : member.id
    const completionDate = completedAt ? new Date(completedAt) : new Date()
    const options = { completeAllItems: completeAllItems ?? false }
    const instance = await this.service.completeInstance(id, completedById, options, getActorId(req), completionDate)
    if (!instance) throw new NotFoundError(`Task instance not found for id ${id}`)

    return okResponse([toTaskInstanceDTO(instance)], { crud: { updatedRowsCount: 1 } })
  }

  skipTaskInstance = async (req: AuthedRequest, _res: Response) => {
    const { id } = IdParamSchema.parse(req.params)
    const instance = await this.service.skipInstance(id, getActorId(req))
    if (!instance) throw new NotFoundError(`Task instance not found for id ${id}`)

    return okResponse([toTaskInstanceDTO(instance)], { crud: { updatedRowsCount: 1 } })
  }

  reopenTaskInstance = async (req: AuthedRequest, _res: Response) => {
    const { id } = IdParamSchema.parse(req.params)
    const instance = await this.service.reopenInstance(id, getActorId(req))
    if (!instance) throw new NotFoundError(`Task instance not found for id ${id}`)

    return okResponse([toTaskInstanceDTO(instance)], { crud: { updatedRowsCount: 1 } })
  }

  deleteTaskInstance = async (req: AuthedRequest, _res: Response) => {
    const { id } = IdParamSchema.parse(req.params)
    const deleted = await this.service.deleteInstance(id, getActorId(req))
    if (!deleted) throw new NotFoundError(`Task instance not found for id ${id}`)

    return okResponse([], { crud: { deletedRowsCount: 1 } })
  }

  notifyInstance = async (req: AuthedRequest, _res: Response) => {
    const { id } = IdParamSchema.parse(req.params)
    const { recipientMemberId } = TaskInstanceNotifySchema.parse(req.body ?? {})

    const logId = await this.manualNotifyService.notify(
      id,
      recipientMemberId !== undefined ? BigInt(recipientMemberId) : undefined,
    )
    if (logId === null) throw new NotFoundError(`Task instance not found for id ${id}`)
    return okResponse([])
  }
}
