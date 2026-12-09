import type { TaskInstanceDto, TaskInstanceStatus } from 'task-service-common'

import { toTaskInstanceItemDTOs } from '@/api/taskInstances/taskInstanceItems.mapper'
import type { TaskInstanceItem } from '@/api/taskInstances/taskInstanceItems.types'
import type { TaskInstance, TaskInstanceFilter } from '@/api/taskInstances/taskInstances.types'
import { toTaskDTO } from '@/api/tasks/tasks.mapper'
import type { Task } from '@/api/tasks/tasks.types'
import { toAuditLogsDTO } from '@/database/mapper/audit.mapper'
import type { AuditLog } from '@/database/schema'
import type { Profile } from '@/lib/authsvc'
import { getProfileUser, toIsoString, toString } from '@/utils/common'

export const toTaskInstanceDTOs = (
  entities: TaskInstance[],
  profiles: Profile[] = [],
  taskInstanceItems: TaskInstanceItem[] = [],
  tasks: Task[] = [],
) =>
  entities.map((entity) =>
    toTaskInstanceDTO(
      entity,
      profiles,
      [],
      taskInstanceItems.filter((item) => item.taskInstanceId === entity.id),
      tasks.find((task) => task.id === entity.taskId) ?? null,
    ),
  )

export const toTaskInstanceDTO = (
  entity: TaskInstance,
  profiles: Profile[] = [],
  auditLogs: AuditLog[] = [],
  taskInstanceItems: TaskInstanceItem[] = [],
  taskEntity: Task | null = null,
  prevInstances: TaskInstanceDto[] = [],
  now: Date = new Date(),
): TaskInstanceDto => ({
  id: toString(entity.id),
  taskId: toString(entity.taskId),
  dueDate: toIsoString(entity.dueDate),
  assignedTo: toString(entity.assignedTo),
  status: entity.status as TaskInstanceStatus,
  notes: entity.notes ?? '',
  isOverdue: entity.status === 'pending' && entity.dueDate < now,
  originalDueDate: toIsoString(entity.originalDueDate),
  originalAssignedTo: toString(entity.originalAssignedTo),
  completedBy: toString(entity.completedBy),
  completedAt: toIsoString(entity.completedAt),
  createdAt: toIsoString(entity.createdAt),
  createdBy: toString(entity.createdBy),
  createdByUser: entity.createdBy && profiles.length > 0 ? getProfileUser(entity.createdBy, profiles) : '',
  updatedAt: toIsoString(entity.updatedAt),
  updatedBy: toString(entity.updatedBy),
  updatedByUser: entity.updatedBy && profiles.length > 0 ? getProfileUser(entity.updatedBy, profiles) : '',
  history: auditLogs.length > 0 && profiles.length > 0 ? toAuditLogsDTO(auditLogs, profiles) : [],
  task: taskEntity ? toTaskDTO(taskEntity, profiles) : null,
  taskInstanceItems: taskInstanceItems.length > 0 ? toTaskInstanceItemDTOs(taskInstanceItems, profiles) : [],
  previousInstances: prevInstances,
})

export const toTaskInstanceFilter = (q: {
  taskId?: string | undefined
  assignedTo?: string | undefined
  status?: TaskInstanceStatus | undefined
  dueFrom?: string | undefined
  dueTo?: string | undefined
}): TaskInstanceFilter => ({
  ...(q.taskId !== undefined && { taskId: BigInt(q.taskId) }),
  ...(q.assignedTo?.trim() &&
    q.assignedTo.trim() !== 'all' && {
      assignedTo: BigInt(q.assignedTo.trim()),
    }),
  ...(q.status !== undefined && { status: q.status }),
  ...(q.dueFrom !== undefined && { dueFrom: new Date(q.dueFrom) }),
  ...(q.dueTo !== undefined && { dueTo: new Date(q.dueTo) }),
})
