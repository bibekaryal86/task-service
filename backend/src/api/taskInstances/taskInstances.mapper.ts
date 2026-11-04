import type { TaskInstanceDto, TaskInstanceStatus } from 'task-service-common'

import { toTaskInstanceItemDTOs } from '@/api/taskInstances/taskInstanceItems.mapper'
import type { TaskInstanceItem } from '@/api/taskInstances/taskInstanceItems.types'
import type { TaskInstance, TaskInstanceFilter } from '@/api/taskInstances/taskInstances.types'
import { toTaskDTO } from '@/api/tasks/tasks.mapper'
import type { Task } from '@/api/tasks/tasks.types'
import { toAuditLogsDTO } from '@/database/mapper/audit.mapper'
import type { AuditLog } from '@/database/schema'
import type { Profile } from '@/lib/authsvc'
import { getProfileUser } from '@/utils/common'

export const toTaskInstanceDTOs = (entities: TaskInstance[]) => entities.map((entity) => toTaskInstanceDTO(entity))

export const toTaskInstanceDTO = (
  entity: TaskInstance,
  auditLogs: AuditLog[] = [],
  profiles: Profile[] = [],
  taskInstanceItems: TaskInstanceItem[] = [],
  taskEntity: Task | null = null,
  now: Date = new Date(),
): TaskInstanceDto => ({
  id: entity.id.toString(),
  taskId: entity.taskId.toString(),
  dueDate: entity.dueDate.toISOString(),
  assignedTo: entity.assignedTo.toString(),
  status: entity.status,
  notes: entity.notes ?? '',
  isOverdue: entity.status === 'pending' && entity.dueDate < now,
  originalDueDate: entity.originalDueDate.toISOString(),
  originalAssignedTo: entity.originalAssignedTo.toString(),
  completedBy: entity.completedBy?.toString() || '',
  completedAt: entity.completedAt?.toISOString() || '',
  createdAt: entity.createdAt.toISOString(),
  createdBy: entity.createdBy?.toString() ?? null,
  createdByUser: entity.createdBy && profiles.length > 0 ? getProfileUser(entity.createdBy, profiles) : null,
  updatedAt: entity.updatedAt.toISOString(),
  updatedBy: entity.updatedBy?.toString() ?? null,
  updatedByUser: entity.updatedBy && profiles.length > 0 ? getProfileUser(entity.updatedBy, profiles) : null,
  history: auditLogs.length > 0 && profiles.length > 0 ? toAuditLogsDTO(auditLogs, profiles) : [],
  task: taskEntity ? toTaskDTO(taskEntity) : null,
  taskInstanceItems: taskInstanceItems.length > 0 ? toTaskInstanceItemDTOs(taskInstanceItems) : [],
})

export const toTaskInstanceFilter = (q: {
  taskId?: string | undefined
  assignedTo?: string | undefined
  status?: TaskInstanceStatus | undefined
  dueFrom?: string | undefined
  dueTo?: string | undefined
}): TaskInstanceFilter => ({
  ...(q.taskId !== undefined && { taskId: BigInt(q.taskId) }),
  ...(q.assignedTo !== undefined && { assignedTo: BigInt(q.assignedTo) }),
  ...(q.status !== undefined && { status: q.status }),
  ...(q.dueFrom !== undefined && { dueFrom: new Date(q.dueFrom) }),
  ...(q.dueTo !== undefined && { dueTo: new Date(q.dueTo) }),
})
