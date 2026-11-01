import type { NotificationConfigDto, LeadTime } from 'task-service-common'

import type { NotificationConfig } from '@/api/notificationConfigs/notificationConfigs.types'
import { toTaskDTO } from '@/api/tasks/tasks.mapper'
import type { Task } from '@/api/tasks/tasks.types'
import { toAuditLogsDTO } from '@/database/mapper/audit.mapper'
import type { AuditLog } from '@/database/schema'
import type { Profile } from '@/lib/auth'
import { getProfileUser } from '@/utils/common'

export const toNotificationConfigDTOs = (entities: NotificationConfig[]): NotificationConfigDto[] =>
  entities.map((entity) => toNotificationConfigDTO(entity, [], [], null))

export const toNotificationConfigDTO = (
  entity: NotificationConfig,
  auditLogs: AuditLog[],
  profiles: Profile[],
  taskEntity: Task | null,
): NotificationConfigDto => ({
  id: entity.id.toString(),
  taskId: entity.taskId.toString(),
  leadTime: entity.leadTime as LeadTime,
  sendTime: entity.sendTime,
  isActive: entity.isActive,
  createdAt: entity.createdAt.toISOString(),
  updatedAt: entity.updatedAt.toISOString(),
  createdBy: entity.createdBy?.toString() ?? null,
  createdByUser: entity.createdBy ? getProfileUser(entity.createdBy, profiles) : null,
  updatedBy: entity.updatedBy?.toString() ?? null,
  updatedByUser: entity.updatedBy ? getProfileUser(entity.updatedBy, profiles) : null,
  history: toAuditLogsDTO(auditLogs, profiles),
  task: taskEntity ? toTaskDTO(taskEntity, [], [], []) : null,
})
