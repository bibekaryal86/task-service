import type { NotificationConfigDto, LeadTime } from 'task-service-common'

import type { NotificationConfig } from '@/api/notificationConfigs/notificationConfigs.types'
import { toTaskDTO } from '@/api/tasks/tasks.mapper'
import type { Task } from '@/api/tasks/tasks.types'
import { toAuditLogsDTO } from '@/database/mapper/audit.mapper'
import type { AuditLog } from '@/database/schema'
import type { Profile } from '@/lib/authsvc'
import { getProfileUser, toIsoString, toString } from '@/utils/common'

export const toNotificationConfigDTOs = (
  entities: NotificationConfig[],
  profiles: Profile[] = [],
): NotificationConfigDto[] => entities.map((entity) => toNotificationConfigDTO(entity, profiles))

export const toNotificationConfigDTO = (
  entity: NotificationConfig,
  profiles: Profile[] = [],
  auditLogs: AuditLog[] = [],
  taskEntity: Task | null = null,
): NotificationConfigDto => ({
  id: toString(entity.id),
  taskId: toString(entity.taskId),
  leadTime: entity.leadTime as LeadTime,
  sendTime: entity.sendTime,
  isActive: entity.isActive,
  createdAt: toIsoString(entity.createdAt),
  updatedAt: toIsoString(entity.updatedAt),
  createdBy: toString(entity.createdBy),
  createdByUser: entity.createdBy && profiles.length > 0 ? getProfileUser(entity.createdBy, profiles) : '',
  updatedBy: toString(entity.updatedBy),
  updatedByUser: entity.updatedBy && profiles.length > 0 ? getProfileUser(entity.updatedBy, profiles) : '',
  history: auditLogs.length > 0 && profiles.length > 0 ? toAuditLogsDTO(auditLogs, profiles) : [],
  task: taskEntity ? toTaskDTO(taskEntity, profiles) : null,
})
