import { mutationOptions, queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  NotificationConfigCreateRequest,
  NotificationConfigUpdateRequest,
  PaginationQuery,
  TaskCreateRequest,
  TaskItemCreateRequest,
  TaskItemUpdateRequest,
  TaskQuery,
  TasksQuery,
  TaskUpdateRequest,
} from 'task-service-common'

import { refQueryKeys } from './useRefQuery.ts'
import { taskInstancesQueryKeys } from './useTaskInstancesQuery.ts'

import { tasksService } from '@/services'

export const tasksQueryKeys = {
  all: ['tasks'] as const,
  lists: () => [...tasksQueryKeys.all, 'list'] as const,
  list: (params: PaginationQuery) => [...tasksQueryKeys.all, 'list', { ...params }] as const,
  details: () => [...tasksQueryKeys.all, 'detail'] as const,
  detail: (id: string, params: TaskQuery) => [...tasksQueryKeys.details(), id, { ...params }] as const,
}

export const tasksMutationKeys = {
  all: ['tasks', 'mutation'] as const,
  create: () => [...tasksMutationKeys.all, 'create'] as const,
  update: () => [...tasksMutationKeys.all, 'update'] as const,
  delete: () => [...tasksMutationKeys.all, 'delete'] as const,
  createItem: () => [...tasksMutationKeys.all, 'create-item'] as const,
  updateItem: () => [...tasksMutationKeys.all, 'update-item'] as const,
  deleteItem: () => [...tasksMutationKeys.all, 'delete-item'] as const,
  createConfig: () => [...tasksMutationKeys.all, 'create-config'] as const,
  updateConfig: () => [...tasksMutationKeys.all, 'update-config'] as const,
}

export const useInvalidateTasks = () => {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: tasksQueryKeys.all })
    void queryClient.invalidateQueries({ queryKey: taskInstancesQueryKeys.all })
    void queryClient.invalidateQueries({ queryKey: refQueryKeys.all })
  }
}

const tasksReadQueries = {
  list: (params: PaginationQuery) =>
    queryOptions({
      queryKey: tasksQueryKeys.list(params),
      queryFn: async () => {
        return await tasksService.readTasks(params)
      },
      staleTime: 60_000,
    }),

  detail: (id: string, params: TaskQuery) =>
    queryOptions({
      queryKey: tasksQueryKeys.detail(id, params),
      queryFn: async () => {
        const [task] = (await tasksService.readTask(id, params)).data
        if (!task) throw new Error(`Task ${id} not found`)
        return task
      },
      staleTime: 60_000,
    }),
}

export const tasksMutationQueries = {
  create: () =>
    mutationOptions({
      mutationKey: tasksMutationKeys.create(),
      mutationFn: async (request: TaskCreateRequest) => {
        return await tasksService.createTask(request)
      },
    }),

  update: () =>
    mutationOptions({
      mutationKey: tasksMutationKeys.update(),
      mutationFn: async ({ id, request }: { id: string; request: TaskUpdateRequest }) => {
        return await tasksService.updateTask(id, request)
      },
    }),

  delete: () =>
    mutationOptions({
      mutationKey: tasksMutationKeys.delete(),
      mutationFn: async (id: string) => {
        return await tasksService.deleteTask(id)
      },
    }),

  createItem: () =>
    mutationOptions({
      mutationKey: tasksMutationKeys.createItem(),
      mutationFn: async ({ taskId, request }: { taskId: string; request: TaskItemCreateRequest }) => {
        return await tasksService.createTaskItem(taskId, request)
      },
    }),

  updateItem: () =>
    mutationOptions({
      mutationKey: tasksMutationKeys.updateItem(),
      mutationFn: async ({
        taskId,
        itemId,
        request,
      }: {
        taskId: string
        itemId: string
        request: TaskItemUpdateRequest
      }) => {
        return await tasksService.updateTaskItem(taskId, itemId, request)
      },
    }),

  deleteItem: () =>
    mutationOptions({
      mutationKey: tasksMutationKeys.deleteItem(),
      mutationFn: async ({ taskId, itemId }: { taskId: string; itemId: string }) => {
        return await tasksService.deleteTaskItem(taskId, itemId)
      },
    }),

  createConfig: () =>
    mutationOptions({
      mutationKey: tasksMutationKeys.createConfig(),
      mutationFn: async ({ taskId, request }: { taskId: string; request: NotificationConfigCreateRequest }) => {
        return await tasksService.createNotificationConfig(taskId, request)
      },
    }),

  updateConfig: () =>
    mutationOptions({
      mutationKey: tasksMutationKeys.updateConfig(),
      mutationFn: async ({
        taskId,
        configId,
        request,
      }: {
        taskId: string
        configId: string
        request: NotificationConfigUpdateRequest
      }) => {
        return await tasksService.updateNotificationConfig(taskId, configId, request)
      },
    }),
}

export const useCreateTask = () => {
  return useMutation({
    ...tasksMutationQueries.create(),
    onSuccess: useInvalidateTasks(),
  })
}

export const useReadTasks = (params: TasksQuery) =>
  useQuery({
    ...tasksReadQueries.list(params),
    select: (data) => ({
      tasks: data.data,
      pageInfo: data.metadata.responsePageInfo,
    }),
  })

export const useReadTask = (id: string, params: TaskQuery) =>
  useQuery({
    ...tasksReadQueries.detail(id, params),
    select: (task) => ({ task }),
  })

export const useUpdateTask = () => {
  return useMutation({
    ...tasksMutationQueries.update(),
    onSuccess: useInvalidateTasks(),
  })
}

export const useDeleteTask = () => {
  const queryClient = useQueryClient()
  return useMutation({
    ...tasksMutationQueries.delete(),
    onSuccess: (_, id) => {
      // The deleted task can still be on screen, and asking for it again would fail, so it is only marked as out of date
      const deleted = [...tasksQueryKeys.details(), id]
      void queryClient.invalidateQueries({ queryKey: deleted, refetchType: 'none' })
      void queryClient.invalidateQueries({ queryKey: tasksQueryKeys.lists() })
      void queryClient.invalidateQueries({ queryKey: taskInstancesQueryKeys.all })
      void queryClient.invalidateQueries({ queryKey: refQueryKeys.all })
    },
  })
}

export const useCreateTaskItem = () => {
  return useMutation({
    ...tasksMutationQueries.createItem(),
    onSuccess: useInvalidateTasks(),
  })
}

export const useUpdateTaskItem = () => {
  return useMutation({
    ...tasksMutationQueries.updateItem(),
    onSuccess: useInvalidateTasks(),
  })
}

export const useDeleteTaskItem = () => {
  return useMutation({
    ...tasksMutationQueries.deleteItem(),
    onSuccess: useInvalidateTasks(),
  })
}

export const useCreateNotificationConfig = () => {
  return useMutation({
    ...tasksMutationQueries.createConfig(),
    onSuccess: useInvalidateTasks(),
  })
}

export const useUpdateNotificationConfig = () => {
  return useMutation({
    ...tasksMutationQueries.updateConfig(),
    onSuccess: useInvalidateTasks(),
  })
}
