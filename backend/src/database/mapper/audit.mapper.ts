import type { AuditLogDto } from 'task-service-common'

import type { AuditLog } from '@/database/schema'

export const toAuditLogsDTO = (entities: AuditLog[]): AuditLogDto[] => entities.map(toAuditLogDTO)

const toAuditLogDTO = (a: AuditLog): AuditLogDto => ({
  id: a.id.toString(),
  action: a.action,
  oldData: a.oldData as Record<string, unknown> | null,
  newData: a.newData as Record<string, unknown> | null,
  changedAt: a.changedAt.toISOString(),
  changedBy: a.changedBy?.toString() ?? null,
})
