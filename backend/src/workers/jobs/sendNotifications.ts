import type { NotificationDispatcher } from '@/notifications/dispatcher'

export const sendNotificationsJob = (dispatcher: NotificationDispatcher) => dispatcher.run()
