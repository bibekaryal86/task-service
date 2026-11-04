import type { AuditLogDto } from 'task-service-common'

import type { AuditLog } from '@/database/schema'
import type { Profile } from '@/lib/authsvc'
import { getProfileUser } from '@/utils/common'

export const toAuditLogsDTO = (entities: AuditLog[], profiles: Profile[]): AuditLogDto[] =>
  entities.map((e) => toAuditLogDTO(e, profiles))

const toAuditLogDTO = (a: AuditLog, profiles: Profile[]): AuditLogDto => ({
  id: a.id.toString(),
  action: a.action,
  oldData: a.oldData as Record<string, unknown> | null,
  newData: a.newData as Record<string, unknown> | null,
  changedAt: a.changedAt.toISOString(),
  changedBy: a.changedBy?.toString() ?? null,
  changedByUser: a.changedBy ? getProfileUser(a.changedBy, profiles) : null,
})
