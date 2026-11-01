import type { TaskItemDto } from 'task-service-common'

import type { TaskItem } from '@/api/tasks/taskItems.types'
import { toTaskDTO } from '@/api/tasks/tasks.mapper'
import type { Task } from '@/api/tasks/tasks.types'
import { toAuditLogsDTO } from '@/database/mapper/audit.mapper'
import type { AuditLog } from '@/database/schema'
import type { Profile } from '@/lib/auth'
import { getProfileUser } from '@/utils/common'

export const toTaskItemDTOs = (entities: TaskItem[]) => entities.map((entity) => toTaskItemDTO(entity, [], [], null))

export const toTaskItemDTO = (
  entity: TaskItem,
  auditLogs: AuditLog[],
  profiles: Profile[],
  taskEntity: Task | null,
): TaskItemDto => ({
  id: entity.id.toString(),
  taskId: entity.taskId.toString(),
  title: entity.title,
  description: entity.description || '',
  position: entity.position,
  isActive: entity.isActive,
  createdAt: entity.createdAt.toISOString(),
  createdBy: entity.createdBy?.toString() ?? null,
  createdByUser: entity.createdBy && profiles.length > 0 ? getProfileUser(entity.createdBy, profiles) : null,
  updatedAt: entity.updatedAt.toISOString(),
  updatedBy: entity.updatedBy?.toString() ?? null,
  updatedByUser: entity.updatedBy && profiles.length > 0 ? getProfileUser(entity.updatedBy, profiles) : null,
  history: auditLogs.length > 0 && profiles.length > 0 ? toAuditLogsDTO(auditLogs, profiles) : [],
  task: taskEntity ? toTaskDTO(taskEntity, [], [], [], []) : null,
})
