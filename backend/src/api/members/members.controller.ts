import type { Request, Response } from 'express'
import {
  type MemberCreateRequest,
  type MemberUpdateRequest,
  MemberCreateSchema,
  MemberUpdateSchema,
  PaginationQuerySchema,
  ParamIdSchema,
  IncludeHistorySchema,
} from 'task-service-common'

import { toMemberDTO, toMemberDTOs } from '@/api/members/members.mapper'
import type { MembersService } from '@/api/members/members.service'
import { NotFoundError } from '@/errors/httpErrors'
import { getActorId } from '@/lib/actor'
import { listProfiles } from '@/lib/auth'
import { okResponse } from '@/lib/requestResponse'
import { extractBearer } from '@/middleware/security'

export class MembersController {
  constructor(private readonly service: MembersService) {}

  createMember = async (req: Request, _res: Response) => {
    const dto: MemberCreateRequest = MemberCreateSchema.parse(req.body)
    const member = await this.service.createMember(dto, getActorId(req))
    //return res.json(okResponse(toMemberDTO([member]), { crud: { insertedRowsCount: 1 } }))
    // no need to do res.json here, just return the ApiResponse object, the handleRoute wrapper will do that for you
    return okResponse([toMemberDTO(member, [], [])], { crud: { insertedRowsCount: 1 } })
  }

  readMembers = async (req: Request, _res: Response) => {
    const { page, limit } = PaginationQuerySchema.parse(req.query)
    const { content, pagination } = await this.service.readMembers(page, limit)
    return okResponse(toMemberDTOs(content), { page: pagination })
  }

  readMember = async (req: Request, _res: Response) => {
    const { id } = ParamIdSchema.parse(req.params)
    const { includeHistory } = IncludeHistorySchema.parse(req.query)

    const result = await this.service.readMember(id, includeHistory)
    if (!result || !result.member) throw new NotFoundError(`No member found with id ${id}`)

    const token = extractBearer(req.headers.authorization) || 'token_error'
    const profiles = await listProfiles(token)

    return okResponse([toMemberDTO(result.member, result.history || [], profiles)])
  }

  updateMember = async (req: Request, _res: Response) => {
    const { id } = ParamIdSchema.parse(req.params)
    const dto: MemberUpdateRequest = MemberUpdateSchema.parse(req.body)
    const member = await this.service.updateMember(id, dto, getActorId(req))

    if (!member) throw new NotFoundError(`No member found with id ${id}`)
    return okResponse([toMemberDTO(member, [], [])], { crud: { updatedRowsCount: 1 } })
  }

  deleteMember = async (req: Request, _res: Response) => {
    const { id } = ParamIdSchema.parse(req.params)
    const deleted = await this.service.deleteMember(id, getActorId(req))

    if (!deleted) throw new NotFoundError(`No member found with id ${id}`)
    return okResponse([], { crud: { deletedRowsCount: 1 } })
  }
}
