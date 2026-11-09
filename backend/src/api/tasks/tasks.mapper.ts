import type { TaskCreateRequest, TaskDto, TaskUpdateRequest } from 'task-service-common'

import { toNotificationConfigDTOs } from '@/api/notificationConfigs/notificationConfigs.mapper'
import type { NotificationConfig } from '@/api/notificationConfigs/notificationConfigs.types'
import { toTaskInstanceDTOs } from '@/api/taskInstances/taskInstances.mapper'
import type { TaskInstance } from '@/api/taskInstances/taskInstances.types'
import { toTaskItemDTOs } from '@/api/tasks/taskItems.mapper'
import type { TaskItem } from '@/api/tasks/taskItems.types'
import type { Task, TaskCreateInput, TaskUpdate } from '@/api/tasks/tasks.types'
import { toAuditLogsDTO } from '@/database/mapper/audit.mapper'
import type { AuditLog } from '@/database/schema'
import type { Profile } from '@/lib/authsvc'
import { getProfileUser } from '@/utils/common'

export const toTaskCreate = (dto: TaskCreateRequest): TaskCreateInput => ({
  title: dto.title.trim(),
  description: dto.description ? dto.description.trim() : '',
  recurrence: dto.recurrence,
  priority: dto.priority,
  effort: dto.effort,
  taskArea: dto.taskArea && dto.taskArea.length > 0 ? dto.taskArea.map((ta) => ta.trim()) : [],
  assignedTo: BigInt(dto.assignedTo),
  startDate: new Date(dto.startDate),
  endDate: dto.endDate ? new Date(dto.endDate) : null,
  isActive: dto.isActive,
  items: dto.items.map((item) => ({
    title: item.title.trim(),
    description: item.description ? item.description.trim() : '',
    isActive: true,
  })),
  notificationConfigs: dto.notificationConfigs.map((config) => ({
    leadTime: config.leadTime,
    sendTime: config.sendTime,
    isActive: true,
  })),
})

export const toTaskUpdate = (dto: TaskUpdateRequest): TaskUpdate => ({
  ...(dto.title !== undefined && { title: dto.title.trim() }),
  ...(dto.description !== undefined && { description: dto.description.trim() }),
  ...(dto.recurrence !== undefined && { recurrence: dto.recurrence }),
  ...(dto.priority !== undefined && { priority: dto.priority }),
  ...(dto.effort !== undefined && { effort: dto.effort }),
  ...(dto.taskArea !== undefined && {
    taskArea: dto.taskArea && dto.taskArea.length > 0 ? dto.taskArea.map((ta) => ta.trim()) : [],
  }),
  ...(dto.assignedTo !== undefined && { assignedTo: BigInt(dto.assignedTo) }),
  ...(dto.startDate !== undefined && { startDate: new Date(dto.startDate) }),
  ...(dto.endDate !== undefined && { endDate: dto.endDate ? new Date(dto.endDate) : null }),
  ...(dto.isActive !== undefined && { isActive: dto.isActive }),
})

export const toTaskDTOs = (entities: Task[]) => entities.map((entity) => toTaskDTO(entity))

export const toTaskDTO = (
  entity: Task,
  taskInstances: TaskInstance[] = [],
  taskItems: TaskItem[] = [],
  auditLogs: AuditLog[] = [],
  profiles: Profile[] = [],
  notificationConfigs: NotificationConfig[] = [],
): TaskDto => ({
  id: entity.id.toString(),
  title: entity.title,
  description: entity.description ?? '',
  recurrence: entity.recurrence,
  priority: entity.priority,
  effort: entity.effort,
  taskArea: entity.taskArea,
  assignedTo: entity.assignedTo.toString(),
  startDate: entity.startDate.toISOString(),
  endDate: entity.endDate?.toISOString() ?? null,
  isActive: entity.isActive,
  createdAt: entity.createdAt.toISOString(),
  createdBy: entity.createdBy?.toString() ?? '',
  createdByUser: entity.createdBy && profiles.length > 0 ? getProfileUser(entity.createdBy, profiles) : '',
  updatedAt: entity.updatedAt.toISOString(),
  updatedBy: entity.updatedBy?.toString() ?? '',
  updatedByUser: entity.updatedBy && profiles.length > 0 ? getProfileUser(entity.updatedBy, profiles) : '',
  history: auditLogs.length > 0 && profiles.length > 0 ? toAuditLogsDTO(auditLogs, profiles) : [],
  taskItems: taskItems.length > 0 ? toTaskItemDTOs(taskItems) : [],
  taskInstances: taskInstances.length > 0 ? toTaskInstanceDTOs(taskInstances) : [],
  notificationConfigs: notificationConfigs.length > 0 ? toNotificationConfigDTOs(notificationConfigs) : [],
})
