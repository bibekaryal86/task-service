import type { MemberDto } from 'task-service-common'

import type { Member } from '@/api/members/members.types'
import { toAuditLogsDTO } from '@/database/mapper/audit.mapper'
import type { AuditLog } from '@/database/schema'
import type { Profile } from '@/lib/auth'
import { getProfileUser } from '@/utils/common'

export const toMemberDTOs = (entities: Member[]): MemberDto[] => entities.map((e) => toMemberDTO(e, [], []))

export const toMemberDTO = (entity: Member, auditLogs: AuditLog[], profiles: Profile[]): MemberDto => ({
  id: entity.id.toString(),
  name: entity.name,
  email: entity.email,
  timezone: entity.timezone,
  createdAt: entity.createdAt.toISOString(),
  createdBy: entity.createdBy?.toString() ?? null,
  updatedAt: entity.updatedAt.toISOString(),
  updatedBy: entity.updatedBy?.toString() ?? null,
  history: toAuditLogsDTO(auditLogs, profiles),
  createdByUser: entity.createdBy ? getProfileUser(entity.createdBy, profiles) : null,
  updatedByUser: entity.updatedBy ? getProfileUser(entity.updatedBy, profiles) : null,
})
