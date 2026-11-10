import type { AuditLogDto } from 'task-service-common'

import type { AuditLog } from '@/database/schema'
import type { Profile } from '@/lib/authsvc'
import { getProfileUser, toIsoString, toObject, toString } from '@/utils/common'

export const toAuditLogsDTO = (entities: AuditLog[], profiles: Profile[]): AuditLogDto[] =>
  entities.map((e) => toAuditLogDTO(e, profiles))

const toAuditLogDTO = (a: AuditLog, profiles: Profile[]): AuditLogDto => ({
  id: a.id.toString(),
  action: a.action,
  oldData: toObject(a.oldData),
  newData: toObject(a.newData),
  changedAt: toIsoString(a.changedAt),
  changedBy: toString(a.changedBy),
  changedByUser: a.changedBy ? getProfileUser(a.changedBy, profiles) : '',
})
