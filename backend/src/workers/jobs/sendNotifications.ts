import type { DigestDispatcher } from '@/notifications/digest.dispatcher'
import type { NotificationDispatcher } from '@/notifications/dispatcher'

export const sendNotificationsJob = (dispatcher: NotificationDispatcher | DigestDispatcher) => dispatcher.run()
