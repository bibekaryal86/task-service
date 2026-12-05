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
import type { Profile } from '@/lib/authsvc'
import { toIsoString, toString } from '@/utils/common'

export const toNotificationLogDTOs = (entities: NotificationLog[], profiles: Profile[] = []): NotificationLogDto[] =>
  entities.map((entity) => toNotificationLogDTO(entity, profiles))

export const toNotificationLogDTO = (
  entity: NotificationLog,
  profiles: Profile[] = [],
  taskEntity: Task | null = null,
  taskInstanceEntity: TaskInstance | null = null,
  notificationConfigEntity: NotificationConfig | null = null,
  recipientMemberEntity: Member | null = null,
): NotificationLogDto => ({
  id: toString(entity.id),
  notificationConfigId: toString(entity.notificationConfigId),
  taskId: toString(entity.taskId),
  taskInstanceId: toString(entity.taskInstanceId),
  notificationType: entity.notificationType as NotificationType,
  recipientMemberId: toString(entity.recipientMemberId),
  sentAt: toIsoString(entity.sentAt),
  status: entity.status as NotificationStatus,
  messageDetails: entity.messageDetails ?? '',
  errorDetails: entity.errorDetails ?? '',
  attemptCount: entity.attemptCount ?? 0,
  task: taskEntity ? toTaskDTO(taskEntity, profiles) : null,
  taskInstance: taskInstanceEntity ? toTaskInstanceDTO(taskInstanceEntity, profiles) : null,
  notificationConfig: notificationConfigEntity ? toNotificationConfigDTO(notificationConfigEntity, profiles) : null,
  recipientMember: recipientMemberEntity ? toMemberDTO(recipientMemberEntity, profiles) : null,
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
// TODO DTO converter to return task, instance, etc
