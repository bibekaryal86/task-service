import type { TaskInstanceItemDto } from 'task-service-common'

import type { TaskInstanceItem } from '@/api/taskInstances/taskInstanceItems.types'
import { toTaskItemDTO } from '@/api/tasks/taskItems.mapper'
import type { TaskItem } from '@/api/tasks/taskItems.types'
import { toAuditLogsDTO } from '@/database/mapper/audit.mapper'
import type { AuditLog } from '@/database/schema'
import type { Profile } from '@/lib/authsvc'
import { getProfileUser, toIsoString, toString } from '@/utils/common'

export const toTaskInstanceItemDTOs = (entities: TaskInstanceItem[], profiles: Profile[] = []) =>
  entities.map((entity) => toTaskInstanceItemDTO(entity, profiles))

export const toTaskInstanceItemDTO = (
  entity: TaskInstanceItem,
  profiles: Profile[] = [],
  auditLogs: AuditLog[] = [],
  taskItemEntity: TaskItem | null = null,
): TaskInstanceItemDto => ({
  id: toString(entity.id),
  taskId: toString(entity.taskId),
  taskInstanceId: toString(entity.taskInstanceId),
  taskItemId: toString(entity.taskItemId),
  title: entity.title,
  notes: entity.notes ?? '',
  position: entity.position,
  isCompleted: entity.isCompleted,
  completedBy: toString(entity.completedBy),
  completedAt: toIsoString(entity.completedAt),
  createdAt: toIsoString(entity.createdAt),
  createdBy: toString(entity.createdBy),
  createdByUser: entity.createdBy && profiles.length > 0 ? getProfileUser(entity.createdBy, profiles) : '',
  updatedAt: toIsoString(entity.updatedAt),
  updatedBy: toString(entity.updatedBy),
  updatedByUser: entity.updatedBy && profiles.length > 0 ? getProfileUser(entity.updatedBy, profiles) : null,
  history: auditLogs.length > 0 && profiles.length > 0 ? toAuditLogsDTO(auditLogs, profiles) : [],
  taskItem: taskItemEntity ? toTaskItemDTO(taskItemEntity, profiles) : null,
})
