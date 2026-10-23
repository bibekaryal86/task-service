import { Router } from 'express'

import { MembersController } from '@/api/members/members.controller'
import { MembersRepository } from '@/api/members/members.repository'
import { MembersService } from '@/api/members/members.service'
import { membersCache } from '@/config/cache'
import { AuditLogsRepository } from '@/database/repository/audit'
import { handleRoute } from '@/lib/requestResponse'

const membersRepository = new MembersRepository()
const auditLogRepository = new AuditLogsRepository()
const membersService = new MembersService(membersRepository, auditLogRepository, membersCache)
const membersController = new MembersController(membersService)

export const membersRouterV1 = Router()

// The industry convention is a plural collection name with the id as a sub-path,
// and the HTTP method says what the action is
// so no need to do /members/member, just use /members and /members/:id
membersRouterV1.post('/', handleRoute(membersController.createMember))
membersRouterV1.get('/', handleRoute(membersController.readMembers))
membersRouterV1.get('/:id', handleRoute(membersController.readMember))
membersRouterV1.patch('/:id', handleRoute(membersController.updateMember))
membersRouterV1.delete('/:id', handleRoute(membersController.deleteMember))
