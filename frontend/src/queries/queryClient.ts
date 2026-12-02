import { QueryClient, useQueryClient } from '@tanstack/react-query'

import { membersQueryKeys } from './useMembersQuery.ts'
import { notificationLogsQueryKeys } from './useNotificationLogsQuery.ts'
import { refQueryKeys } from './useRefQuery.ts'
import { taskInstancesQueryKeys } from './useTaskInstancesQuery.ts'
import { tasksQueryKeys } from './useTasksQuery.ts'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
      staleTime: 60_000,
      gcTime: 5 * 60_000,
    },
    mutations: {
      retry: 0,
    },
  },
})

export const useInvalidateQueryKeys = () => {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: tasksQueryKeys.all })
    void queryClient.invalidateQueries({ queryKey: taskInstancesQueryKeys.all })
    void queryClient.invalidateQueries({ queryKey: ['configs'] })
    void queryClient.invalidateQueries({ queryKey: notificationLogsQueryKeys.all })
    void queryClient.invalidateQueries({ queryKey: membersQueryKeys.all })
    void queryClient.invalidateQueries({ queryKey: refQueryKeys.all })
  }
}
