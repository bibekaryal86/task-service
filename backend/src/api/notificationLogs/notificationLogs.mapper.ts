import type { NotificationLogDto, NotificationStatus, NotificationType } from 'task-service-common'

import { toMemberDTO } from '@/api/members/members.mapper'
import type { Member } from '@/api/members/members.types'
import { toNotificationConfigDTO } from '@/api/notificationConfigs/notificationConfigs.mapper'
import type { NotificationConfig } from '@/api/notificationConfigs/notificationConfigs.types'
import type { NotificationLog, NotificationLogFilter } from '@/api/notificationLogs/notificationLogs.types'
import { toTaskInstanceDTO } from '@/api/taskInstances/taskInstances.mapper'
import type { TaskInstance } from '@/api/taskInstances/taskInstances.types'
import { toTaskDTO } from '@/api/tasks/tasks.mapper'
import type { Task } from '@/api/tasks/tasks.types'

export const toNotificationLogDTOs = (entities: NotificationLog[]): NotificationLogDto[] =>
  entities.map((entity) => toNotificationLogDTO(entity, null, null, null, null))

export const toNotificationLogDTO = (
  entity: NotificationLog,
  taskEntity: Task | null,
  taskInstanceEntity: TaskInstance | null,
  notificationConfigEntity: NotificationConfig | null,
  recipientMemberEntity: Member | null,
): NotificationLogDto => ({
  id: entity.id.toString(),
  notificationConfigId: entity.notificationConfigId?.toString() ?? '',
  taskId: entity.taskId.toString(),
  taskInstanceId: entity.taskInstanceId.toString(),
  notificationType: entity.notificationType,
  recipientMemberId: entity.recipientMemberId.toString(),
  sentAt: entity.sentAt.toISOString(),
  status: entity.status,
  messageDetails: entity.messageDetails,
  errorDetails: entity.errorDetails,
  attemptCount: entity.attemptCount,
  task: taskEntity ? toTaskDTO(taskEntity, [], [], []) : null,
  taskInstance: taskInstanceEntity ? toTaskInstanceDTO(taskInstanceEntity, [], [], [], null) : null,
  notificationConfig: notificationConfigEntity ? toNotificationConfigDTO(notificationConfigEntity, [], [], null) : null,
  recipientMember: recipientMemberEntity ? toMemberDTO(recipientMemberEntity, [], []) : null,
})

export const toNotificationLogFilter = (q: {
  taskId?: string | undefined
  taskInstanceId?: string | undefined
  notificationConfigId?: string | undefined
  recipientMemberId?: string | undefined
  type?: NotificationType | undefined
  status?: NotificationStatus | undefined
  sentFrom?: string | undefined
  sentTo?: string | undefined
}): NotificationLogFilter => ({
  ...(q.taskId !== undefined && { taskId: BigInt(q.taskId) }),
  ...(q.taskInstanceId !== undefined && { taskInstanceId: BigInt(q.taskInstanceId) }),
  ...(q.notificationConfigId !== undefined && { notificationConfigId: BigInt(q.notificationConfigId) }),
  ...(q.recipientMemberId !== undefined && { recipientMemberId: BigInt(q.recipientMemberId) }),
  ...(q.type !== undefined && { type: q.type }),
  ...(q.status !== undefined && { status: q.status }),
  ...(q.sentFrom !== undefined && { sentFrom: new Date(q.sentFrom) }),
  ...(q.sentTo !== undefined && { sentTo: new Date(q.sentTo) }),
})
// TODO in mappers check size before converting another object
// TODO DTO converter to return task, instance, etc
