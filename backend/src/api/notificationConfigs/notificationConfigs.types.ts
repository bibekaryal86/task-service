import { notificationConfigs } from '@/database/schema'

export type NotificationConfig = typeof notificationConfigs.$inferSelect

export type NotificationConfigCreate = Pick<
  typeof notificationConfigs.$inferInsert,
  'taskId' | 'leadTime' | 'sendTime' | 'isActive'
>

// taskId is excluded on purpose: notification_logs has a composite FK on (id, task_id)
export type NotificationConfigUpdate = Partial<Pick<NotificationConfigCreate, 'leadTime' | 'sendTime' | 'isActive'>>
