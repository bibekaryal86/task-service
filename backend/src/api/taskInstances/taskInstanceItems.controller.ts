import type { Request, Response } from 'express'
import { TaskInstanceIdParamSchema, TaskInstanceItemParamsSchema, TaskInstanceNotesSchema } from 'task-service-common'

import type { MembersService } from '@/api/members/members.service'
import { toTaskInstanceItemDTO, toTaskInstanceItemDTOs } from '@/api/taskInstances/taskInstanceItems.mapper'
import type { TaskInstanceItemsService } from '@/api/taskInstances/taskInstanceItems.service'
import { NotFoundError } from '@/errors'
import { type AuthedRequest, getActorId, getMember } from '@/lib/actor'
import { listProfiles } from '@/lib/authsvc'
import { okResponse } from '@/lib/requestResponse'

export class TaskInstanceItemsController {
  constructor(
    private readonly service: TaskInstanceItemsService,
    private readonly membersService: MembersService,
  ) {}

  readTaskInstanceItems = async (req: Request, _res: Response) => {
    const { instanceId } = TaskInstanceIdParamSchema.parse(req.params)
    const [items, profiles] = await Promise.all([this.service.readItems(instanceId), listProfiles()])
    if (!items) throw new NotFoundError(`Task instance not found for id ${instanceId}`)
    return okResponse(toTaskInstanceItemDTOs(items, profiles))
  }

  completeTaskInstanceItem = async (req: AuthedRequest, _res: Response) => {
    const { instanceId, itemId } = TaskInstanceItemParamsSchema.parse(req.params)

    const member = getMember(req, await this.membersService.readAllMembers())
    const change = await this.service.completeItem(instanceId, itemId, member.id, getActorId(req))
    if (!change)
      throw new NotFoundError(`Task instance item not found for task instance ${instanceId} and id ${itemId}`)

    return okResponse([toTaskInstanceItemDTO(change.item)], {
      crud: { updatedRowsCount: change.instanceChanged ? 2 : 1 },
    })
  }

  reopenTaskInstanceItem = async (req: AuthedRequest, _res: Response) => {
    const { instanceId, itemId } = TaskInstanceItemParamsSchema.parse(req.params)
    const change = await this.service.reopenItem(instanceId, itemId, getActorId(req))
    if (!change)
      throw new NotFoundError(`Task instance item not found for task instance ${instanceId} and id ${itemId}`)

    return okResponse([toTaskInstanceItemDTO(change.item)], {
      crud: { updatedRowsCount: change.instanceChanged ? 2 : 1 },
    })
  }

  updateTaskInstanceItemNotes = async (req: AuthedRequest, _res: Response) => {
    const { instanceId, itemId } = TaskInstanceItemParamsSchema.parse(req.params)
    const { notes } = TaskInstanceNotesSchema.parse(req.body)

    const item = await this.service.updateNotes(instanceId, itemId, notes, getActorId(req))
    if (!item) throw new NotFoundError(`Task instance item not found for task instance ${instanceId} and id ${itemId}`)

    return okResponse([toTaskInstanceItemDTO(item)], { crud: { updatedRowsCount: 1 } })
  }
}
