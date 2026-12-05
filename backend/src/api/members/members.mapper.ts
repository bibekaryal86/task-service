import type { MemberDto } from 'task-service-common'

import type { Member } from '@/api/members/members.types'
import { toAuditLogsDTO } from '@/database/mapper/audit.mapper'
import type { AuditLog } from '@/database/schema'
import type { Profile } from '@/lib/authsvc'
import { getProfileUser, toIsoString, toString } from '@/utils/common'

export const toMemberDTOs = (entities: Member[], profiles: Profile[] = []): MemberDto[] =>
  entities.map((entity) => toMemberDTO(entity, profiles))

export const toMemberDTO = (entity: Member, profiles: Profile[] = [], auditLogs: AuditLog[] = []): MemberDto => ({
  id: toString(entity.id),
  name: entity.name,
  email: entity.email,
  timezone: entity.timezone,
  createdAt: toIsoString(entity.createdAt),
  createdBy: toString(entity.createdBy),
  createdByUser: entity.createdBy && profiles.length > 0 ? getProfileUser(entity.createdBy, profiles) : '',
  updatedAt: toIsoString(entity.updatedAt),
  updatedBy: toString(entity.updatedBy),
  updatedByUser: entity.updatedBy && profiles.length > 0 ? getProfileUser(entity.updatedBy, profiles) : '',
  history: auditLogs.length > 0 && profiles.length > 0 ? toAuditLogsDTO(auditLogs, profiles) : [],
})
