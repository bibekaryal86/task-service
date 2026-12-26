import { mutationOptions, queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  TaskInstanceCompleteRequest,
  TaskInstanceCreateRequest,
  TaskInstanceDto,
  TaskInstanceNotifyRequest,
  TaskInstanceQuery,
  TaskInstancesQuery,
  TaskInstanceUpdateRequest,
} from 'task-service-common'

import { tasksQueryKeys } from './useTasksQuery.ts'

import { taskInstancesService } from '@/services'

// Callers should pass stable values, such as start-of-day dates or memoized params for Dates
export const taskInstancesQueryKeys = {
  all: ['task-instances'] as const,
  lists: () => [...taskInstancesQueryKeys.all, 'list'] as const,
  list: (...lists: TaskInstancesQuery[]) =>
    [...taskInstancesQueryKeys.all, 'list', ...lists.map((params) => ({ ...params }))] as const,
  details: () => [...taskInstancesQueryKeys.all, 'detail'] as const,
  detail: (id: string, params: TaskInstanceQuery) => [...taskInstancesQueryKeys.details(), id, { ...params }] as const,
}

export const taskInstancesMutationKeys = {
  all: ['task-instances', 'mutation'] as const,
  create: () => [...taskInstancesMutationKeys.all, 'create'] as const,
  update: () => [...taskInstancesMutationKeys.all, 'update'] as const,
  complete: () => [...taskInstancesMutationKeys.all, 'complete'] as const,
  skip: () => [...taskInstancesMutationKeys.all, 'skip'] as const,
  reopen: () => [...taskInstancesMutationKeys.all, 'reopen'] as const,
  delete: () => [...taskInstancesMutationKeys.all, 'delete'] as const,
  notify: () => [...taskInstancesMutationKeys.all, 'notify'] as const,
  completeItem: () => [...taskInstancesMutationKeys.all, 'complete-item'] as const,
  reopenItem: () => [...taskInstancesMutationKeys.all, 'reopen-item'] as const,
}

const useInvalidateTaskInstances = () => {
  const qc = useQueryClient()
  return () => {
    void qc.invalidateQueries({ queryKey: taskInstancesQueryKeys.all })
    void qc.invalidateQueries({ queryKey: tasksQueryKeys.all }) // a task shows its instances
  }
}

/** The server returns a limited number per page, so this reads the pages after the requested one as well. */
const readAllPages = async (params: TaskInstancesQuery): Promise<TaskInstanceDto[]> => {
  const first = await taskInstancesService.readTaskInstances(params)
  const { totalPages } = first.metadata.responsePageInfo
  const nextPages = Array.from({ length: Math.max(0, totalPages - params.page) }, (_, i) => params.page + 1 + i)
  const rest = await Promise.all(nextPages.map((page) => taskInstancesService.readTaskInstances({ ...params, page })))
  return [first, ...rest].flatMap((response) => response.data)
}

const taskInstancesReadQueries = {
  list: (...lists: TaskInstancesQuery[]) =>
    queryOptions({
      queryKey: taskInstancesQueryKeys.list(...lists),
      queryFn: async () => {
        const taskInstances = (await Promise.all(lists.map(readAllPages))).flat()
        // An instance that changes while the pages are read can be on two of them
        return [...new Map(taskInstances.map((t) => [t.id, t])).values()]
      },
      staleTime: 60_000,
    }),

  detail: (id: string, params: TaskInstanceQuery) =>
    queryOptions({
      queryKey: taskInstancesQueryKeys.detail(id, params),
      queryFn: async () => {
        const [instance] = (await taskInstancesService.readTaskInstance(id, params)).data
        if (!instance) throw new Error(`Task instance ${id} not found`)
        return instance
      },
      staleTime: 60_000,
    }),
}

export const taskInstancesMutationQueries = {
  create: () =>
    mutationOptions({
      mutationKey: taskInstancesMutationKeys.create(),
      mutationFn: async (request: TaskInstanceCreateRequest) => {
        return await taskInstancesService.createTaskInstance(request)
      },
    }),

  update: () =>
    mutationOptions({
      mutationKey: taskInstancesMutationKeys.update(),
      mutationFn: async ({ id, request }: { id: string; request: TaskInstanceUpdateRequest }) => {
        return await taskInstancesService.updateTaskInstance(id, request)
      },
    }),

  complete: () =>
    mutationOptions({
      mutationKey: taskInstancesMutationKeys.complete(),
      mutationFn: async ({ id, request }: { id: string; request: TaskInstanceCompleteRequest }) => {
        return await taskInstancesService.completeTaskInstance(id, request)
      },
    }),

  skip: () =>
    mutationOptions({
      mutationKey: taskInstancesMutationKeys.skip(),
      mutationFn: async (id: string) => {
        return await taskInstancesService.skipTaskInstance(id)
      },
    }),

  reopen: () =>
    mutationOptions({
      mutationKey: taskInstancesMutationKeys.reopen(),
      mutationFn: async (id: string) => {
        return await taskInstancesService.reopenTaskInstance(id)
      },
    }),

  delete: () =>
    mutationOptions({
      mutationKey: taskInstancesMutationKeys.delete(),
      mutationFn: async (id: string) => {
        return await taskInstancesService.deleteTaskInstance(id)
      },
    }),

  notify: () =>
    mutationOptions({
      mutationKey: taskInstancesMutationKeys.notify(),
      mutationFn: async ({ id, request }: { id: string; request: TaskInstanceNotifyRequest }) => {
        return await taskInstancesService.notifyTaskInstance(id, request)
      },
    }),

  completeItem: () =>
    mutationOptions({
      mutationKey: taskInstancesMutationKeys.completeItem(),
      mutationFn: async ({ instanceId, itemId }: { instanceId: string; itemId: string }) => {
        return await taskInstancesService.completeTaskInstanceItem(instanceId, itemId)
      },
    }),

  reopenItem: () =>
    mutationOptions({
      mutationKey: taskInstancesMutationKeys.reopenItem(),
      mutationFn: async ({ instanceId, itemId }: { instanceId: string; itemId: string }) => {
        return await taskInstancesService.reopenTaskInstanceItem(instanceId, itemId)
      },
    }),
}

export const useCreateTaskInstance = () => {
  return useMutation({
    ...taskInstancesMutationQueries.create(),
    onSuccess: useInvalidateTaskInstances(),
  })
}

/** Reads every instance that matches any of the given filters, as one list that loads, fails and refreshes as a whole. */
export const useReadTaskInstances = (...lists: TaskInstancesQuery[]) =>
  useQuery({
    ...taskInstancesReadQueries.list(...lists),
    select: (taskInstances) => ({ taskInstances }),
  })

export const useReadTaskInstance = (id: string, params: TaskInstanceQuery) =>
  useQuery({
    ...taskInstancesReadQueries.detail(id, params),
    select: (taskInstance) => ({ taskInstance }),
  })

export const useUpdateTaskInstance = () => {
  return useMutation({
    ...taskInstancesMutationQueries.update(),
    onSuccess: useInvalidateTaskInstances(),
  })
}

export const useCompleteTaskInstance = () => {
  return useMutation({
    ...taskInstancesMutationQueries.complete(),
    onSuccess: useInvalidateTaskInstances(),
  })
}

export const useSkipTaskInstance = () => {
  return useMutation({
    ...taskInstancesMutationQueries.skip(),
    onSuccess: useInvalidateTaskInstances(),
  })
}

export const useReopenTaskInstance = () => {
  return useMutation({
    ...taskInstancesMutationQueries.reopen(),
    onSuccess: useInvalidateTaskInstances(),
  })
}

export const useDeleteTaskInstance = () => {
  return useMutation({
    ...taskInstancesMutationQueries.delete(),
    onSuccess: useInvalidateTaskInstances(),
  })
}

export const useNotifyTaskInstance = () => {
  return useMutation({
    ...taskInstancesMutationQueries.notify(),
    onSuccess: useInvalidateTaskInstances(),
  })
}

export const useCompleteTaskInstanceItem = () => {
  return useMutation({
    ...taskInstancesMutationQueries.completeItem(),
    onSuccess: useInvalidateTaskInstances(),
  })
}

export const useReopenTaskInstanceItem = () => {
  return useMutation({
    ...taskInstancesMutationQueries.reopenItem(),
    onSuccess: useInvalidateTaskInstances(),
  })
}

// TODO
// // "anything task-instance related is saving" (global spinner / beforeunload guard)
// const saving = useIsMutating({ mutationKey: taskInstancesMutationKeys.all }) > 0
//
// // disable just the checkbox whose request is in flight
// const pendingItemIds = useMutationState({
//   filters: { mutationKey: taskInstancesMutationKeys.completeItem(), status: 'pending' },
//   select: (m) => (m.state.variables as { itemId: string }).itemId,
// })
