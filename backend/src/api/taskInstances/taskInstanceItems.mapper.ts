import type { TaskInstanceItemDto } from 'task-service-common'

import type { TaskInstanceItem } from '@/api/taskInstances/taskInstanceItems.types'
import { toTaskItemDTO } from '@/api/tasks/taskItems.mapper'
import type { TaskItem } from '@/api/tasks/taskItems.types'
import { toAuditLogsDTO } from '@/database/mapper/audit.mapper'
import type { AuditLog } from '@/database/schema'
import type { Profile } from '@/lib/auth'
import { getProfileUser } from '@/utils/common'

export const toTaskInstanceItemDTOs = (entities: TaskInstanceItem[]) =>
  entities.map((entity) => toTaskInstanceItemDTO(entity, [], [], null))

export const toTaskInstanceItemDTO = (
  entity: TaskInstanceItem,
  auditLogs: AuditLog[],
  profiles: Profile[],
  taskItemEntity: TaskItem | null,
): TaskInstanceItemDto => ({
  id: entity.id.toString(),
  taskId: entity.taskId.toString(),
  taskInstanceId: entity.taskInstanceId.toString(),
  taskItemId: entity.taskItemId.toString(),
  title: entity.title,
  notes: entity.notes ?? '',
  position: entity.position,
  isCompleted: entity.isCompleted,
  completedBy: entity.completedBy?.toString() || '',
  completedAt: entity.completedAt?.toISOString() || '',
  createdAt: entity.createdAt.toISOString(),
  createdBy: entity.createdBy?.toString() ?? null,
  createdByUser: entity.createdBy && profiles.length > 0 ? getProfileUser(entity.createdBy, profiles) : null,
  updatedAt: entity.updatedAt.toISOString(),
  updatedBy: entity.updatedBy?.toString() ?? null,
  updatedByUser: entity.updatedBy && profiles.length > 0 ? getProfileUser(entity.updatedBy, profiles) : null,
  history: auditLogs.length > 0 && profiles.length > 0 ? toAuditLogsDTO(auditLogs, profiles) : [],
  taskItem: taskItemEntity ? toTaskItemDTO(taskItemEntity, [], [], null) : null,
})
