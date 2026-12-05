import { useQuery } from '@tanstack/react-query'

import { refService } from '@/services'

export const refQueryKeys = {
  all: ['ref'] as const,
  taskAreas: () => [...refQueryKeys.all, 'task-areas'] as const,
}

export const useReadTaskAreas = () =>
  useQuery({
    queryKey: refQueryKeys.taskAreas(),
    queryFn: () => refService.readTaskAreas(),
    select: (data) => ({
      taskAreas: data.data,
    }),
    staleTime: 60_000,
  })
