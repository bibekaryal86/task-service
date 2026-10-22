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

import { toMemberDTO } from '@/api/members/members.mapper'
import type { MembersService } from '@/api/members/members.service'
import { failResponse, okResponse } from '@/lib/requestResponse'

export class MembersController {
  constructor(private readonly service: MembersService) {}

  createMember = async (req: Request, _res: Response) => {
    const dto: MemberCreateRequest = MemberCreateSchema.parse(req.body)
    const member = await this.service.createMember(dto)
    //return res.json(okResponse(toMemberDTO([member]), { crud: { insertedRowsCount: 1 } }))
    // no need to do res.json here, just return the ApiResponse object, the handleRoute wrapper will do that for you
    return okResponse(toMemberDTO([member]), { crud: { insertedRowsCount: 1 } })
  }

  readMembers = async (req: Request, _res: Response) => {
    const { page, limit } = PaginationQuerySchema.parse(req.query)
    const { content, pagination } = await this.service.readMembers(page, limit)
    // return res.json(okResponse(toMemberDTO(content), { page: pagination }))
    return okResponse(toMemberDTO(content), { page: pagination })
  }

  readMember = async (req: Request, _res: Response) => {
    const { id } = ParamIdSchema.parse(req.params)
    const { includeHistory } = IncludeHistorySchema.parse(req.query)
    const member = await this.service.readMember(id, includeHistory)
    // if (!member) return res.status(404).json(failResponse('Member not found'))
    if (!member) return failResponse('Member not found...')
    // return res.json(okResponse(toMemberDTO([member])))
    return okResponse(toMemberDTO([member]))
  }

  updateMember = async (req: Request, _res: Response) => {
    const { id } = ParamIdSchema.parse(req.params)
    const dto: MemberUpdateRequest = MemberUpdateSchema.parse(req.body)
    const member = await this.service.updateMember(id, dto)

    // if (!member) return res.status(404).json(failResponse('Member not found'))
    if (!member) return failResponse('Member not found...')
    // return res.json(okResponse(toMemberDTO([member]), { crud: { updatedRowsCount: 1 } }))
    return okResponse(toMemberDTO([member]), { crud: { updatedRowsCount: 1 } })
  }

  deleteMember = async (req: Request, _res: Response) => {
    const { id } = ParamIdSchema.parse(req.params)
    const deleted = await this.service.deleteMember(id)

    // if (!deleted) return res.status(404).json(failResponse('Member not found'))
    if (!deleted) return failResponse('Member not found...')
    // return res.json(okResponse([], { crud: { deletedRowsCount: 1 } }))
    return okResponse([], { crud: { deletedRowsCount: 1 } })
  }
}
