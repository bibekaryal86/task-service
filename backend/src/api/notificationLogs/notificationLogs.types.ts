import type { NotificationStatus, NotificationType } from 'task-service-common'

import { notificationLogs } from '@/database/schema'

export type NotificationLog = typeof notificationLogs.$inferSelect

export interface NotificationLogFilter {
  taskId?: bigint | undefined
  taskInstanceId?: bigint | undefined
  notificationConfigId?: bigint | undefined
  recipientMemberId?: bigint | undefined
  type?: NotificationType | undefined
  status?: NotificationStatus | undefined
  sentFrom?: Date | undefined
  sentTo?: Date | undefined
}
