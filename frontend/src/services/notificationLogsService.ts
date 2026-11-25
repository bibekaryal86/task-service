import type { ApiResponse, NotificationLogDto, NotificationLogsQuery } from 'task-service-common'

import { apiHelperCore } from '@/utils'

export const notificationLogsService = {
  readNotificationLogs: async (params?: NotificationLogsQuery): Promise<ApiResponse<NotificationLogDto>> => {
    return apiHelperCore.get<ApiResponse<NotificationLogDto>, NotificationLogsQuery>('/v1/notification-logs', params)
  },
}
