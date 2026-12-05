import { Router } from 'express'
import { permissions } from 'task-service-common'

import { MembersController } from '@/api/members/members.controller'
import { MembersRepository } from '@/api/members/members.repository'
import { MembersService } from '@/api/members/members.service'
import { membersCache } from '@/config/cache'
import { AuditLogsRepository } from '@/database/repository/audit'
import { handleRoute } from '@/lib/requestResponse'
import { requirePermission } from '@/middleware/security'

const membersRepository = new MembersRepository()
const auditLogRepository = new AuditLogsRepository()
const membersService = new MembersService(membersRepository, auditLogRepository, membersCache)
const membersController = new MembersController(membersService)

export const membersRouterV1 = Router()

// The industry convention is a plural collection name with the id as a sub-path,
// and the HTTP method says what the action is
// so no need to do /members/member, just use /members and /members/:id
membersRouterV1.post('/', requirePermission(permissions.members.create), handleRoute(membersController.createMember))
membersRouterV1.get('/', requirePermission(permissions.members.read), handleRoute(membersController.readMembers))
membersRouterV1.get('/:id', requirePermission(permissions.members.read), handleRoute(membersController.readMember))
membersRouterV1.patch(
  '/:id',
  requirePermission(permissions.members.update),
  handleRoute(membersController.updateMember),
)
membersRouterV1.delete(
  '/:id',
  requirePermission(permissions.members.delete),
  handleRoute(membersController.deleteMember),
)
