import { useQuery } from '@tanstack/react-query'
import type { NotificationLogsQuery } from 'task-service-common'

import { notificationLogsService } from '@/services'

export const notificationLogsQueryKeys = {
  all: ['notificationLogs'] as const,
  lists: () => [...notificationLogsQueryKeys.all, 'list'] as const,
  list: (params?: NotificationLogsQuery) => [...notificationLogsQueryKeys.lists(), params ?? {}] as const,
}

export const useReadNotificationLogs = (params?: NotificationLogsQuery) =>
  useQuery({
    queryKey: notificationLogsQueryKeys.list(params),
    queryFn: () => notificationLogsService.readNotificationLogs(params),
    select: (data) => ({
      logs: data.data,
      pageInfo: data.metadata.responsePageInfo,
    }),
    staleTime: 60_000,
  })
