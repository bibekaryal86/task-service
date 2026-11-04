import type { MemberDto } from 'task-service-common'

import type { Member } from '@/api/members/members.types'
import { toAuditLogsDTO } from '@/database/mapper/audit.mapper'
import type { AuditLog } from '@/database/schema'
import type { Profile } from '@/lib/authsvc'
import { getProfileUser } from '@/utils/common'

export const toMemberDTOs = (entities: Member[]): MemberDto[] => entities.map((entity) => toMemberDTO(entity))

export const toMemberDTO = (entity: Member, auditLogs: AuditLog[] = [], profiles: Profile[] = []): MemberDto => ({
  id: entity.id.toString(),
  name: entity.name,
  email: entity.email,
  timezone: entity.timezone,
  createdAt: entity.createdAt.toISOString(),
  createdBy: entity.createdBy?.toString() ?? null,
  createdByUser: entity.createdBy && profiles.length > 0 ? getProfileUser(entity.createdBy, profiles) : null,
  updatedAt: entity.updatedAt.toISOString(),
  updatedBy: entity.updatedBy?.toString() ?? null,
  updatedByUser: entity.updatedBy && profiles.length > 0 ? getProfileUser(entity.updatedBy, profiles) : null,
  history: auditLogs.length > 0 && profiles.length > 0 ? toAuditLogsDTO(auditLogs, profiles) : [],
})
