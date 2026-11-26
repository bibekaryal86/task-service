import type { TaskItemDto } from 'task-service-common'

import type { TaskItem } from '@/api/tasks/taskItems.types'
import { toTaskDTO } from '@/api/tasks/tasks.mapper'
import type { Task } from '@/api/tasks/tasks.types'
import { toAuditLogsDTO } from '@/database/mapper/audit.mapper'
import type { AuditLog } from '@/database/schema'
import type { Profile } from '@/lib/authsvc'
import { getProfileUser, toIsoString, toString } from '@/utils/common'

export const toTaskItemDTOs = (entities: TaskItem[], profiles: Profile[] = []) =>
  entities.map((entity) => toTaskItemDTO(entity, profiles))

export const toTaskItemDTO = (
  entity: TaskItem,
  profiles: Profile[] = [],
  auditLogs: AuditLog[] = [],
  taskEntity: Task | null = null,
): TaskItemDto => ({
  id: toString(entity.id),
  taskId: toString(entity.taskId),
  title: entity.title,
  description: entity.description ?? '',
  position: entity.position,
  isActive: entity.isActive,
  createdAt: toIsoString(entity.createdAt),
  createdBy: toString(entity.createdBy),
  createdByUser: entity.createdBy && profiles.length > 0 ? getProfileUser(entity.createdBy, profiles) : '',
  updatedAt: toIsoString(entity.updatedAt),
  updatedBy: toString(entity.updatedBy),
  updatedByUser: entity.updatedBy && profiles.length > 0 ? getProfileUser(entity.updatedBy, profiles) : '',
  history: auditLogs.length > 0 && profiles.length > 0 ? toAuditLogsDTO(auditLogs, profiles) : [],
  task: taskEntity ? toTaskDTO(taskEntity, profiles) : null,
})
