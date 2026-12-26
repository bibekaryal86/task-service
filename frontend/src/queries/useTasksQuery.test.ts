import type { QueryClient } from '@tanstack/react-query'
import { act, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { membersQueryKeys } from './useMembersQuery'
import { notificationLogsQueryKeys } from './useNotificationLogsQuery'
import { refQueryKeys } from './useRefQuery'
import { taskInstancesQueryKeys } from './useTaskInstancesQuery'
import {
  tasksMutationKeys,
  tasksQueryKeys,
  useCreateNotificationConfig,
  useCreateTask,
  useCreateTaskItem,
  useDeleteTask,
  useDeleteTaskItem,
  useInvalidateTasks,
  useReadTask,
  useReadTasks,
  useUpdateNotificationConfig,
  useUpdateTask,
  useUpdateTaskItem,
} from './useTasksQuery'

import { isInvalidated, mutationKeysInCache, renderHookWithClient, seedQuery } from '@/tests'

const mocks = vi.hoisted(() => ({
  createTask: vi.fn(),
  readTasks: vi.fn(),
  readTask: vi.fn(),
  updateTask: vi.fn(),
  deleteTask: vi.fn(),
  createTaskItem: vi.fn(),
  updateTaskItem: vi.fn(),
  deleteTaskItem: vi.fn(),
  createNotificationConfig: vi.fn(),
  updateNotificationConfig: vi.fn(),
}))
vi.mock('@/services', () => ({ tasksService: mocks }))

const task1 = { id: 't1', title: 'Bins' }
const task2 = { id: 't2', title: 'Dishes' }
const pageInfo = { page: 1, limit: 20, total: 2 }
const apiResponse = <T>(data: T[]) => ({ data, metadata: { responsePageInfo: pageInfo } })
const listParams = (page: number) => ({ page, limit: 20 }) as never
const detailParams = { includeItems: true } as never
const request = { title: 'x' } as never

const argsOf = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls[0]

beforeEach(() => {
  vi.resetAllMocks()
})

describe('tasksQueryKeys', () => {
  it('prefixes list and detail keys with the root, so one invalidation covers both', () => {
    expect(tasksQueryKeys.list(listParams(1)).slice(0, 1)).toEqual(tasksQueryKeys.all)
    expect(tasksQueryKeys.detail('t1', detailParams).slice(0, 1)).toEqual(tasksQueryKeys.all)
  })

  it('makes list keys match the lists() prefix', () => {
    expect(tasksQueryKeys.list(listParams(1)).slice(0, 2)).toEqual(tasksQueryKeys.lists())
  })

  it('keys a list by its params and a detail by id and params', () => {
    expect(tasksQueryKeys.list(listParams(1))).not.toEqual(tasksQueryKeys.list(listParams(2)))
    expect(tasksQueryKeys.detail('t1', detailParams)).not.toEqual(tasksQueryKeys.detail('t2', detailParams))
  })

  it('keeps mutation keys under their own namespace', () => {
    expect(tasksMutationKeys.update().slice(0, 2)).toEqual(tasksMutationKeys.all)
    expect(tasksMutationKeys.all).not.toEqual(tasksQueryKeys.all)
  })
})

describe('useReadTasks', () => {
  it('exposes the tasks and page info', async () => {
    mocks.readTasks.mockResolvedValue(apiResponse([task1, task2]))

    const { result } = renderHookWithClient(() => useReadTasks(listParams(1)))

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual({ tasks: [task1, task2], pageInfo })
    expect(mocks.readTasks).toHaveBeenCalledWith(listParams(1))
  })

  it('reuses the cache for equal params, even as a new object', async () => {
    mocks.readTasks.mockResolvedValue(apiResponse([task1]))
    const first = renderHookWithClient(() => useReadTasks(listParams(1)))
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true))

    const second = renderHookWithClient(() => useReadTasks(listParams(1)), { client: first.client })

    await waitFor(() => expect(second.result.current.isSuccess).toBe(true))
    expect(mocks.readTasks).toHaveBeenCalledTimes(1)
  })

  it('fetches again for different params', async () => {
    mocks.readTasks.mockResolvedValue(apiResponse([task1]))
    const first = renderHookWithClient(() => useReadTasks(listParams(1)))
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true))

    const second = renderHookWithClient(() => useReadTasks(listParams(2)), { client: first.client })

    await waitFor(() => expect(second.result.current.isSuccess).toBe(true))
    expect(mocks.readTasks).toHaveBeenCalledTimes(2)
  })

  it('surfaces a failed request as an error state', async () => {
    mocks.readTasks.mockRejectedValue(new Error('boom'))

    const { result } = renderHookWithClient(() => useReadTasks(listParams(1)))

    await waitFor(() => expect(result.current.isError).toBe(true))
  })
})

describe('useReadTask', () => {
  it('fetches one task by id and exposes the first result as { task }', async () => {
    mocks.readTask.mockResolvedValue(apiResponse([task1]))

    const { result } = renderHookWithClient(() => useReadTask('t1', detailParams))

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(mocks.readTask).toHaveBeenCalledWith('t1', detailParams)
    expect(result.current.data).toEqual({ task: task1 })
  })

  it('ends in an error with a clear message when the task does not exist', async () => {
    mocks.readTask.mockResolvedValue(apiResponse([]))

    const { result } = renderHookWithClient(() => useReadTask('t9', detailParams))

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.error).toEqual(new Error('Task t9 not found'))
  })

  it('fetches again when the id changes', async () => {
    mocks.readTask.mockImplementation(async (id: string) => apiResponse([id === 't1' ? task1 : task2]))
    const { result, rerender } = renderHookWithClient((id: string) => useReadTask(id, detailParams), {
      initialProps: 't1',
    })
    await waitFor(() => expect(result.current.data).toEqual({ task: task1 }))

    rerender('t2')

    await waitFor(() => expect(result.current.data).toEqual({ task: task2 }))
  })
})

describe('task mutations', () => {
  const mutations = [
    {
      name: 'useCreateTask',
      hook: useCreateTask,
      variables: request,
      service: mocks.createTask,
      expectedArgs: [request],
      key: tasksMutationKeys.create(),
    },
    {
      name: 'useUpdateTask',
      hook: useUpdateTask,
      variables: { id: 't1', request },
      service: mocks.updateTask,
      expectedArgs: ['t1', request],
      key: tasksMutationKeys.update(),
    },
    {
      name: 'useDeleteTask',
      hook: useDeleteTask,
      variables: 't1',
      service: mocks.deleteTask,
      expectedArgs: ['t1'],
      key: tasksMutationKeys.delete(),
    },
    {
      name: 'useCreateTaskItem',
      hook: useCreateTaskItem,
      variables: { taskId: 't1', request },
      service: mocks.createTaskItem,
      expectedArgs: ['t1', request],
      key: tasksMutationKeys.createItem(),
    },
    {
      name: 'useUpdateTaskItem',
      hook: useUpdateTaskItem,
      variables: { taskId: 't1', itemId: 'i9', request },
      service: mocks.updateTaskItem,
      expectedArgs: ['t1', 'i9', request],
      key: tasksMutationKeys.updateItem(),
    },
    {
      name: 'useDeleteTaskItem',
      hook: useDeleteTaskItem,
      variables: { taskId: 't1', itemId: 'i9' },
      service: mocks.deleteTaskItem,
      expectedArgs: ['t1', 'i9'],
      key: tasksMutationKeys.deleteItem(),
    },
    {
      name: 'useCreateNotificationConfig',
      hook: useCreateNotificationConfig,
      variables: { taskId: 't1', request },
      service: mocks.createNotificationConfig,
      expectedArgs: ['t1', request],
      key: tasksMutationKeys.createConfig(),
    },
    {
      name: 'useUpdateNotificationConfig',
      hook: useUpdateNotificationConfig,
      variables: { taskId: 't1', configId: 'c9', request },
      service: mocks.updateNotificationConfig,
      expectedArgs: ['t1', 'c9', request],
      key: tasksMutationKeys.updateConfig(),
    },
  ]

  const affected = [
    tasksQueryKeys.list(listParams(1)),
    tasksQueryKeys.detail('t1', detailParams),
    taskInstancesQueryKeys.list({ page: 1 } as never),
    refQueryKeys.taskAreas(),
  ]
  const unaffected = [membersQueryKeys.lists(), notificationLogsQueryKeys.list()]

  const seedAll = (client: QueryClient) => {
    for (const key of [...affected, ...unaffected]) seedQuery(client, key)
  }

  describe.each(mutations)('$name', ({ hook, variables, service, expectedArgs, key }) => {
    it('calls the service with the mapped arguments', async () => {
      service.mockResolvedValue(apiResponse([task1]))
      const { result } = renderHookWithClient(() => hook())

      await act(async () => {
        await result.current.mutateAsync(variables as never)
      })

      expect(argsOf(service)?.slice(0, expectedArgs.length)).toEqual(expectedArgs)
    })

    it('registers its mutation key', async () => {
      service.mockResolvedValue(apiResponse([task1]))
      const { result, client } = renderHookWithClient(() => hook())

      await act(async () => {
        await result.current.mutateAsync(variables as never)
      })

      expect(mutationKeysInCache(client)).toContainEqual(key)
    })

    it('invalidates tasks, task instances and task areas on success, but not members or logs', async () => {
      service.mockResolvedValue(apiResponse([task1]))
      const { result, client } = renderHookWithClient(() => hook())
      seedAll(client)

      await act(async () => {
        await result.current.mutateAsync(variables as never)
      })

      for (const queryKey of affected) expect(isInvalidated(client, queryKey)).toBe(true)
      for (const queryKey of unaffected) expect(isInvalidated(client, queryKey)).toBe(false)
    })

    it('invalidates nothing when the request fails', async () => {
      service.mockRejectedValue(new Error('nope'))
      const { result, client } = renderHookWithClient(() => hook())
      seedAll(client)

      await act(async () => {
        await expect(result.current.mutateAsync(variables as never)).rejects.toThrow('nope')
      })

      for (const queryKey of [...affected, ...unaffected]) expect(isInvalidated(client, queryKey)).toBe(false)
    })
  })

  it('refreshes a mounted task list after a mutation', async () => {
    mocks.readTasks.mockResolvedValueOnce(apiResponse([task1])).mockResolvedValueOnce(apiResponse([task1, task2]))
    mocks.createTask.mockResolvedValue(apiResponse([task2]))
    const { result } = renderHookWithClient(() => ({ list: useReadTasks(listParams(1)), create: useCreateTask() }))
    await waitFor(() => expect(result.current.list.data?.tasks).toHaveLength(1))

    await act(async () => {
      await result.current.create.mutateAsync(request)
    })

    await waitFor(() => expect(result.current.list.data?.tasks).toHaveLength(2))
  })
})

describe('useInvalidateTasks', () => {
  it('returns a function that invalidates tasks, task instances and task areas', () => {
    const { result, client } = renderHookWithClient(() => useInvalidateTasks())
    seedQuery(client, tasksQueryKeys.list(listParams(1)))
    seedQuery(client, taskInstancesQueryKeys.list({ page: 1 } as never))
    seedQuery(client, refQueryKeys.taskAreas())
    seedQuery(client, membersQueryKeys.lists())

    act(() => result.current())

    expect(isInvalidated(client, tasksQueryKeys.list(listParams(1)))).toBe(true)
    expect(isInvalidated(client, taskInstancesQueryKeys.list({ page: 1 } as never))).toBe(true)
    expect(isInvalidated(client, refQueryKeys.taskAreas())).toBe(true)
    expect(isInvalidated(client, membersQueryKeys.lists())).toBe(false)
  })
})
