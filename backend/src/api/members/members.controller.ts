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
import { toAuditLogDTO } from '@/database/mapper/audit.mapper'
import { failSingleResponse, okResponse, okSingleResponse } from '@/lib/requestResponse'

export class MembersController {
  constructor(private readonly service: MembersService) {}

  createMember = async (req: Request, _res: Response) => {
    const dto: MemberCreateRequest = MemberCreateSchema.parse(req.body)
    const member = await this.service.createMember(dto)
    //return res.json(okResponse(toMemberDTO([member]), { crud: { insertedRowsCount: 1 } }))
    // no need to do res.json here, just return the ApiResponse object, the handleRoute wrapper will do that for you
    return okSingleResponse(toMemberDTO(member), [], { crud: { insertedRowsCount: 1 } })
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
    if (!result) return failSingleResponse('Member not found')

    return okSingleResponse(toMemberDTO(result.member), result.history?.map(toAuditLogDTO) || [])
  }

  updateMember = async (req: Request, _res: Response) => {
    const { id } = ParamIdSchema.parse(req.params)
    const dto: MemberUpdateRequest = MemberUpdateSchema.parse(req.body)
    const member = await this.service.updateMember(id, dto)

    if (!member) return failSingleResponse('Member not found...')
    return okSingleResponse(toMemberDTO(member), [], { crud: { updatedRowsCount: 1 } })
  }

  deleteMember = async (req: Request, _res: Response) => {
    const { id } = ParamIdSchema.parse(req.params)
    const deleted = await this.service.deleteMember(id)

    if (!deleted) return failSingleResponse('Member not found...')
    return okSingleResponse({}, [], { crud: { deletedRowsCount: 1 } })
  }
}
