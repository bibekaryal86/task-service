import { Router } from 'express'

import { MembersController } from '@/api/members/members.controller'
import { MembersRepository } from '@/api/members/members.repository'
import { MembersService } from '@/api/members/members.service'
import { membersCache } from '@/config/cache'
import { handleRoute, handleRouteSingleResponse } from '@/lib/requestResponse'
import { AuditLogsRepository } from '@/database/repository/audit'

const membersRepository = new MembersRepository()
const auditLogRepository = new AuditLogsRepository()
const membersService = new MembersService(membersRepository, auditLogRepository, membersCache)
const membersController = new MembersController(membersService)

export const membersRouterV1 = Router()

// The industry convention is a plural collection name with the id as a sub-path,
// and the HTTP method says what the action is
// so no need to do /members/member, just use /members and /members/:id
membersRouterV1.post('/', handleRouteSingleResponse(membersController.createMember))
membersRouterV1.get('/', handleRoute(membersController.readMembers))
membersRouterV1.get('/:id', handleRouteSingleResponse(membersController.readMember))
membersRouterV1.patch('/:id', handleRouteSingleResponse(membersController.updateMember))
membersRouterV1.delete('/:id', handleRouteSingleResponse(membersController.deleteMember))
