import type { Request, Response } from 'express'
import {
  type MemberCreateRequest,
  type MemberUpdateRequest,
  MemberRequestSchema,
  PaginationQuerySchema,
  ParamIdSchema,
} from 'task-service-common'

import { toMemberDTO } from '@/api/members/members.mapper'
import type { MembersService } from '@/api/members/members.service'
import { failResponse, okResponse } from '@/lib/requestResponse'

export class MembersController {
  constructor(private readonly service: MembersService) {}

  createMember = async (req: Request) => {
    const dto: MemberCreateRequest = MemberRequestSchema.parse(req.body)
    const member = await this.service.createMember(dto)
    return okResponse(toMemberDTO([member]), { crud: { insertedRowsCount: 1 } })
  }

  readMembers = async (req: Request) => {
    const { page, limit } = PaginationQuerySchema.parse(req.query)
    const { content, pagination } = await this.service.readMembers(page, limit)
    return okResponse(toMemberDTO(content), { page: pagination })
  }

  updateMember = async (req: Request, res: Response) => {
    const { id } = ParamIdSchema.parse(req.params)
    const dto: MemberUpdateRequest = MemberRequestSchema.parse(req.body)
    const member = await this.service.updateMember(id, dto)

    if (!member) return res.status(404).json(failResponse('Member not found'))

    return okResponse(toMemberDTO([member]), { crud: { updatedRowsCount: 1 } })
  }

  deleteMember = async (req: Request, res: Response) => {
    const { id } = ParamIdSchema.parse(req.params)
    const deleted = await this.service.deleteMember(id)

    if (!deleted) return res.status(404).json(failResponse('Member not found'))
    return okResponse([], { crud: { deletedRowsCount: 1 } })
  }
}
