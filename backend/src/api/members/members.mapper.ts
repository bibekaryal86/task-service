import type { MemberDto } from 'task-service-common'

import type { Member } from '@/api/members/members.types'
import { toAuditLogsDTO } from '@/database/mapper/audit.mapper'
import type { AuditLog } from '@/database/schema'

export const toMemberDTOs = (entities: Member[]): MemberDto[] => entities.map((e) => toMemberDTO(e, []))

export const toMemberDTO = (entity: Member, auditLogs: AuditLog[]): MemberDto => ({
  id: entity.id.toString(),
  name: entity.name,
  email: entity.email,
  timezone: entity.timezone,
  createdAt: entity.createdAt.toISOString(),
  updatedAt: entity.updatedAt.toISOString(),
  history: toAuditLogsDTO(auditLogs),
})
