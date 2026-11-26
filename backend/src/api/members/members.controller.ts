import type { Request, Response } from 'express'
import {
  type MemberCreateRequest,
  type MemberUpdateRequest,
  MemberCreateSchema,
  MemberUpdateSchema,
  PaginationQuerySchema,
  IdParamSchema,
  IncludeHistorySchema,
  HistoryQuerySchema,
  permissions,
} from 'task-service-common'

import { toMemberDTO, toMemberDTOs } from '@/api/members/members.mapper'
import type { MembersService } from '@/api/members/members.service'
import { NotFoundError } from '@/errors/httpErrors'
import { type AuthedRequest, getActorId } from '@/lib/actor'
import { listProfiles } from '@/lib/authsvc'
import { checkPermission } from '@/lib/permission'
import { okResponse } from '@/lib/requestResponse'

export class MembersController {
  constructor(private readonly service: MembersService) {}

  createMember = async (req: AuthedRequest, _res: Response) => {
    const dto: MemberCreateRequest = MemberCreateSchema.parse(req.body)
    const member = await this.service.createMember(dto, getActorId(req))
    //return res.json(okResponse(toMemberDTO([member]), { crud: { insertedRowsCount: 1 } }))
    // no need to do res.json here, just return the ApiResponse object, the handleRoute wrapper will do that for you
    return okResponse([toMemberDTO(member)], { crud: { insertedRowsCount: 1 } })
  }

  readMembers = async (req: Request, _res: Response) => {
    const { page, limit } = PaginationQuerySchema.parse(req.query)
    const [{ content, pagination }, profiles] = await Promise.all([
      this.service.readMembers(page, limit),
      listProfiles(),
    ])
    return okResponse(toMemberDTOs(content, profiles), { page: pagination })
  }

  readMember = async (req: Request, _res: Response) => {
    const { id } = IdParamSchema.parse(req.params)
    const { includeHistory } = IncludeHistorySchema.parse(req.query)
    const { historyPage, historyLimit } = HistoryQuerySchema.parse(req.query)
    const canIncludeHistory = includeHistory ? checkPermission(req, false, permissions.members.audit) : false
    const historyQuery = canIncludeHistory ? { historyPage, historyLimit } : null

    const [result, profiles] = await Promise.all([this.service.readMember(id, historyQuery), listProfiles()])

    if (!result || !result.member) throw new NotFoundError(`Member not found with id ${id}`)

    return okResponse([toMemberDTO(result.member, profiles, result.history)])
  }

  updateMember = async (req: AuthedRequest, _res: Response) => {
    const { id } = IdParamSchema.parse(req.params)
    const dto: MemberUpdateRequest = MemberUpdateSchema.parse(req.body)
    const member = await this.service.updateMember(id, dto, getActorId(req))

    if (!member) throw new NotFoundError(`Member not found with id ${id}`)
    return okResponse([toMemberDTO(member)], { crud: { updatedRowsCount: 1 } })
  }

  deleteMember = async (req: AuthedRequest, _res: Response) => {
    const { id } = IdParamSchema.parse(req.params)
    const deleted = await this.service.deleteMember(id, getActorId(req))

    if (!deleted) throw new NotFoundError(`Member not found with id ${id}`)
    return okResponse([], { crud: { deletedRowsCount: 1 } })
  }
}
