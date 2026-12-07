import type { TaskCreateRequest, TaskDto, TaskEffort, TaskPriority, TaskUpdateRequest } from 'task-service-common'

import { toNotificationConfigDTOs } from '@/api/notificationConfigs/notificationConfigs.mapper'
import type { NotificationConfig } from '@/api/notificationConfigs/notificationConfigs.types'
import { toTaskInstanceDTOs } from '@/api/taskInstances/taskInstances.mapper'
import type { TaskInstance } from '@/api/taskInstances/taskInstances.types'
import { toTaskItemDTOs } from '@/api/tasks/taskItems.mapper'
import type { TaskItem } from '@/api/tasks/taskItems.types'
import type { Task, TaskCreateInput, TaskFilter, TaskUpdate } from '@/api/tasks/tasks.types'
import { toAuditLogsDTO } from '@/database/mapper/audit.mapper'
import type { AuditLog } from '@/database/schema'
import type { Profile } from '@/lib/authsvc'
import { getProfileUser, toIsoString, toString } from '@/utils/common'

export const toTaskCreate = (dto: TaskCreateRequest): TaskCreateInput => ({
  title: dto.title.trim().toUpperCase(),
  description: dto.description ? dto.description.trim().toUpperCase() : '',
  recurrence: dto.recurrence,
  priority: dto.priority,
  effort: dto.effort,
  taskArea: dto.taskArea && dto.taskArea.length > 0 ? dto.taskArea.map((ta) => ta.trim().toUpperCase()) : [],
  assignedTo: BigInt(dto.assignedTo),
  startDate: new Date(dto.startDate),
  endDate: dto.endDate ? new Date(dto.endDate) : null,
  isActive: dto.isActive,
  items: dto.items.map((item) => ({
    title: item.title.trim().toUpperCase(),
    description: item.description ? item.description.trim().toUpperCase() : '',
    isActive: true,
  })),
  notificationConfigs: dto.notificationConfigs.map((config) => ({
    leadTime: config.leadTime,
    sendTime: config.sendTime,
    isActive: true,
  })),
})

export const toTaskUpdate = (dto: TaskUpdateRequest): TaskUpdate => ({
  ...(dto.title !== undefined && { title: dto.title.trim().toUpperCase() }),
  ...(dto.description !== undefined && { description: dto.description.trim().toUpperCase() }),
  ...(dto.recurrence !== undefined && { recurrence: dto.recurrence }),
  ...(dto.priority !== undefined && { priority: dto.priority }),
  ...(dto.effort !== undefined && { effort: dto.effort }),
  ...(dto.taskArea !== undefined && {
    taskArea: dto.taskArea && dto.taskArea.length > 0 ? dto.taskArea.map((ta) => ta.trim().toUpperCase()) : [],
  }),
  ...(dto.assignedTo !== undefined && { assignedTo: BigInt(dto.assignedTo) }),
  ...(dto.startDate !== undefined && { startDate: new Date(dto.startDate) }),
  ...(dto.endDate !== undefined && { endDate: dto.endDate ? new Date(dto.endDate) : null }),
  ...(dto.isActive !== undefined && { isActive: dto.isActive }),
})

export const toTaskDTOs = (entities: Task[], profiles: Profile[] = []) =>
  entities.map((entity) => toTaskDTO(entity, profiles))

export const toTaskDTO = (
  entity: Task,
  profiles: Profile[] = [],
  taskInstances: TaskInstance[] = [],
  taskItems: TaskItem[] = [],
  auditLogs: AuditLog[] = [],
  notificationConfigs: NotificationConfig[] = [],
): TaskDto => ({
  id: toString(entity.id),
  title: entity.title,
  description: entity.description ?? '',
  recurrence: entity.recurrence,
  priority: entity.priority as TaskPriority,
  effort: entity.effort as TaskEffort,
  taskArea: entity.taskArea,
  assignedTo: toString(entity.assignedTo),
  startDate: toIsoString(entity.startDate),
  endDate: toIsoString(entity.endDate),
  isActive: entity.isActive,
  createdAt: toIsoString(entity.createdAt),
  createdBy: toString(entity.createdBy),
  createdByUser: entity.createdBy && profiles.length > 0 ? getProfileUser(entity.createdBy, profiles) : '',
  updatedAt: toIsoString(entity.updatedAt),
  updatedBy: toString(entity.updatedBy),
  updatedByUser: entity.updatedBy && profiles.length > 0 ? getProfileUser(entity.updatedBy, profiles) : '',
  history: auditLogs.length > 0 && profiles.length > 0 ? toAuditLogsDTO(auditLogs, profiles) : [],
  taskItems: taskItems.length > 0 ? toTaskItemDTOs(taskItems, profiles) : [],
  taskInstances: taskInstances.length > 0 ? toTaskInstanceDTOs(taskInstances, profiles) : [],
  notificationConfigs: notificationConfigs.length > 0 ? toNotificationConfigDTOs(notificationConfigs, profiles) : [],
})

export const toTaskFilter = (q: {
  assignedTo?: string | undefined
  isActive?: 'all' | 'active' | 'inactive' | undefined
  recurrence?: 'all' | 'once' | 'recurring' | undefined
  title?: string | undefined
  taskArea?: string[] | undefined
}): TaskFilter => ({
  ...(q.assignedTo?.trim() &&
    q.assignedTo.trim() !== 'all' && {
      assignedTo: BigInt(q.assignedTo.trim()),
    }),
  ...(q.isActive === 'active' && { isActive: true }),
  ...(q.isActive === 'inactive' && { isActive: false }),
  ...(q.recurrence === 'once' && { recurrence: 0 }),
  ...(q.recurrence === 'recurring' && { recurrence: 1 }),
  ...(q.title?.trim() && { title: q.title.trim() }),
  ...(q.taskArea !== undefined && {
    taskArea: q.taskArea.map((area) => area.trim()).filter(Boolean),
  }),
})
