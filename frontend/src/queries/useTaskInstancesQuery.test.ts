import type { QueryClient } from '@tanstack/react-query'
import { act, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { membersQueryKeys } from './useMembersQuery'
import { notificationLogsQueryKeys } from './useNotificationLogsQuery'
import { refQueryKeys } from './useRefQuery'
import {
  taskInstancesMutationKeys,
  taskInstancesQueryKeys,
  useCompleteTaskInstance,
  useCompleteTaskInstanceItem,
  useCreateTaskInstance,
  useDeleteTaskInstance,
  useNotifyTaskInstance,
  useReadTaskInstance,
  useReadTaskInstances,
  useReopenTaskInstance,
  useReopenTaskInstanceItem,
  useSkipTaskInstance,
  useUpdateTaskInstance,
} from './useTaskInstancesQuery'
import { tasksQueryKeys } from './useTasksQuery'

import { isInvalidated, mutationKeysInCache, renderHookWithClient, seedQuery } from '@/tests'

const mocks = vi.hoisted(() => ({
  createTaskInstance: vi.fn(),
  readTaskInstances: vi.fn(),
  readTaskInstance: vi.fn(),
  updateTaskInstance: vi.fn(),
  completeTaskInstance: vi.fn(),
  skipTaskInstance: vi.fn(),
  reopenTaskInstance: vi.fn(),
  deleteTaskInstance: vi.fn(),
  notifyTaskInstance: vi.fn(),
  completeTaskInstanceItem: vi.fn(),
  reopenTaskInstanceItem: vi.fn(),
}))
vi.mock('@/services', () => ({ taskInstancesService: mocks }))

const instance1 = { id: 'ti1', status: 'pending' }
const instance2 = { id: 'ti2', status: 'pending' }
const pageInfo = { totalItems: 2, totalPages: 1, pageNumber: 1, perPage: 100 }
const apiResponse = <T>(data: T[]) => ({ data, metadata: { responsePageInfo: pageInfo } })
const listParams = (dueTo: string) => ({ page: 1, limit: 100, dueTo }) as never
const detailParams = { includeItems: true } as never
const request = { note: 'x' } as never

const argsOf = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls[0]

beforeEach(() => {
  vi.resetAllMocks()
})

describe('taskInstancesQueryKeys', () => {
  it('prefixes list and detail keys with the root, so one invalidation covers both', () => {
    expect(taskInstancesQueryKeys.list(listParams('a')).slice(0, 1)).toEqual(taskInstancesQueryKeys.all)
    expect(taskInstancesQueryKeys.detail('ti1', detailParams).slice(0, 1)).toEqual(taskInstancesQueryKeys.all)
  })

  it('makes list keys match the lists() prefix', () => {
    expect(taskInstancesQueryKeys.list(listParams('a')).slice(0, 2)).toEqual(taskInstancesQueryKeys.lists())
  })

  it('keys a list by its params and a detail by id and params', () => {
    expect(taskInstancesQueryKeys.list(listParams('a'))).not.toEqual(taskInstancesQueryKeys.list(listParams('b')))
    expect(taskInstancesQueryKeys.detail('ti1', detailParams)).not.toEqual(
      taskInstancesQueryKeys.detail('ti2', detailParams),
    )
  })

  it('keeps mutation keys under their own namespace, with a distinct key per mutation', () => {
    const keys = Object.entries(taskInstancesMutationKeys)
      .filter(([name]) => name !== 'all')
      .map(([, build]) => JSON.stringify((build as () => readonly string[])()))

    expect(new Set(keys).size).toBe(keys.length)
    expect(taskInstancesMutationKeys.complete().slice(0, 2)).toEqual(taskInstancesMutationKeys.all)
  })
})

describe('useReadTaskInstances', () => {
  it('exposes the instances, with a single request when they fit on one page', async () => {
    mocks.readTaskInstances.mockResolvedValue(apiResponse([instance1, instance2]))

    const { result } = renderHookWithClient(() => useReadTaskInstances(listParams('a')))

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual({ taskInstances: [instance1, instance2] })
    expect(mocks.readTaskInstances.mock.calls).toEqual([[listParams('a')]])
  })

  describe('with several pages', () => {
    const page = (data: unknown[], totalPages: number) => ({ data, metadata: { responsePageInfo: { totalPages } } })
    const instance3 = { id: 'ti3', status: 'pending' }

    it('reads and joins all of them, in order', async () => {
      const pages = [[instance1], [instance2], [instance3]]
      mocks.readTaskInstances.mockImplementation(async (p: { page: number }) => page(pages[p.page - 1], 3))

      const { result } = renderHookWithClient(() => useReadTaskInstances(listParams('a')))

      await waitFor(() => expect(result.current.isSuccess).toBe(true))
      expect(result.current.data?.taskInstances).toEqual([instance1, instance2, instance3])
      expect(mocks.readTaskInstances.mock.calls.map(([p]) => p)).toEqual(
        [1, 2, 3].map((n) => ({ page: n, limit: 100, dueTo: 'a' })),
      )
    })

    it('lists an instance once when it moved to the next page in between', async () => {
      const pages = [
        [instance1, instance2],
        [instance2, instance3],
      ]
      mocks.readTaskInstances.mockImplementation(async (p: { page: number }) => page(pages[p.page - 1], 2))

      const { result } = renderHookWithClient(() => useReadTaskInstances(listParams('a')))

      await waitFor(() => expect(result.current.isSuccess).toBe(true))
      expect(result.current.data?.taskInstances).toEqual([instance1, instance2, instance3])
    })

    it('fails as a whole when a later page fails, rather than showing part of the list', async () => {
      mocks.readTaskInstances.mockResolvedValueOnce(page([instance1], 2)).mockRejectedValue(new Error('boom'))

      const { result } = renderHookWithClient(() => useReadTaskInstances(listParams('a')))

      await waitFor(() => expect(result.current.isError).toBe(true))
      expect(result.current.data).toBeUndefined()
    })
  })

  it('joins several lists into one', async () => {
    mocks.readTaskInstances.mockImplementation(async (p: { dueTo: string }) =>
      apiResponse([p.dueTo === 'a' ? instance1 : instance2]),
    )

    const { result } = renderHookWithClient(() => useReadTaskInstances(listParams('a'), listParams('b')))

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual({ taskInstances: [instance1, instance2] })
  })

  it('reuses the cache for equal params, even as a new object', async () => {
    mocks.readTaskInstances.mockResolvedValue(apiResponse([instance1]))
    const first = renderHookWithClient(() => useReadTaskInstances(listParams('a')))
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true))

    const second = renderHookWithClient(() => useReadTaskInstances(listParams('a')), { client: first.client })

    await waitFor(() => expect(second.result.current.isSuccess).toBe(true))
    expect(mocks.readTaskInstances).toHaveBeenCalledTimes(1)
  })

  it('fetches again for different params', async () => {
    mocks.readTaskInstances.mockResolvedValue(apiResponse([instance1]))
    const first = renderHookWithClient(() => useReadTaskInstances(listParams('a')))
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true))

    const second = renderHookWithClient(() => useReadTaskInstances(listParams('b')), { client: first.client })

    await waitFor(() => expect(second.result.current.isSuccess).toBe(true))
    expect(mocks.readTaskInstances).toHaveBeenCalledTimes(2)
  })

  it('surfaces a failed request as an error state', async () => {
    mocks.readTaskInstances.mockRejectedValue(new Error('boom'))

    const { result } = renderHookWithClient(() => useReadTaskInstances(listParams('a')))

    await waitFor(() => expect(result.current.isError).toBe(true))
  })
})

describe('useReadTaskInstance', () => {
  it('fetches one instance by id and exposes the first result as { taskInstance }', async () => {
    mocks.readTaskInstance.mockResolvedValue(apiResponse([instance1]))

    const { result } = renderHookWithClient(() => useReadTaskInstance('ti1', detailParams))

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(mocks.readTaskInstance).toHaveBeenCalledWith('ti1', detailParams)
    expect(result.current.data).toEqual({ taskInstance: instance1 })
  })

  it('ends in an error with a clear message when the instance does not exist', async () => {
    mocks.readTaskInstance.mockResolvedValue(apiResponse([]))

    const { result } = renderHookWithClient(() => useReadTaskInstance('ti9', detailParams))

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.error).toEqual(new Error('Task instance ti9 not found'))
  })

  it('fetches again when the id changes', async () => {
    mocks.readTaskInstance.mockImplementation(async (id: string) => apiResponse([id === 'ti1' ? instance1 : instance2]))
    const { result, rerender } = renderHookWithClient((id: string) => useReadTaskInstance(id, detailParams), {
      initialProps: 'ti1',
    })
    await waitFor(() => expect(result.current.data).toEqual({ taskInstance: instance1 }))

    rerender('ti2')

    await waitFor(() => expect(result.current.data).toEqual({ taskInstance: instance2 }))
  })
})

describe('task instance mutations', () => {
  const mutations = [
    {
      name: 'useCreateTaskInstance',
      hook: useCreateTaskInstance,
      variables: request,
      service: mocks.createTaskInstance,
      expectedArgs: [request],
      key: taskInstancesMutationKeys.create(),
    },
    {
      name: 'useUpdateTaskInstance',
      hook: useUpdateTaskInstance,
      variables: { id: 'ti1', request },
      service: mocks.updateTaskInstance,
      expectedArgs: ['ti1', request],
      key: taskInstancesMutationKeys.update(),
    },
    {
      name: 'useCompleteTaskInstance',
      hook: useCompleteTaskInstance,
      variables: { id: 'ti1', request },
      service: mocks.completeTaskInstance,
      expectedArgs: ['ti1', request],
      key: taskInstancesMutationKeys.complete(),
    },
    {
      name: 'useSkipTaskInstance',
      hook: useSkipTaskInstance,
      variables: 'ti1',
      service: mocks.skipTaskInstance,
      expectedArgs: ['ti1'],
      key: taskInstancesMutationKeys.skip(),
    },
    {
      name: 'useReopenTaskInstance',
      hook: useReopenTaskInstance,
      variables: 'ti1',
      service: mocks.reopenTaskInstance,
      expectedArgs: ['ti1'],
      key: taskInstancesMutationKeys.reopen(),
    },
    {
      name: 'useDeleteTaskInstance',
      hook: useDeleteTaskInstance,
      variables: 'ti1',
      service: mocks.deleteTaskInstance,
      expectedArgs: ['ti1'],
      key: taskInstancesMutationKeys.delete(),
    },
    {
      name: 'useNotifyTaskInstance',
      hook: useNotifyTaskInstance,
      variables: { id: 'ti1', request },
      service: mocks.notifyTaskInstance,
      expectedArgs: ['ti1', request],
      key: taskInstancesMutationKeys.notify(),
    },
    // Instance id first, item id second. A swap here would complete the wrong item.
    {
      name: 'useCompleteTaskInstanceItem',
      hook: useCompleteTaskInstanceItem,
      variables: { instanceId: 'ti1', itemId: 'i9' },
      service: mocks.completeTaskInstanceItem,
      expectedArgs: ['ti1', 'i9'],
      key: taskInstancesMutationKeys.completeItem(),
    },
    {
      name: 'useReopenTaskInstanceItem',
      hook: useReopenTaskInstanceItem,
      variables: { instanceId: 'ti1', itemId: 'i9' },
      service: mocks.reopenTaskInstanceItem,
      expectedArgs: ['ti1', 'i9'],
      key: taskInstancesMutationKeys.reopenItem(),
    },
  ]

  // A task shows its instances, so it is out of date as well
  const affected = [
    taskInstancesQueryKeys.list(listParams('a')),
    taskInstancesQueryKeys.detail('ti1', detailParams),
    tasksQueryKeys.detail('t1', {} as never),
  ]
  const unaffected = [membersQueryKeys.lists(), notificationLogsQueryKeys.list(), refQueryKeys.taskAreas()]

  const seedAll = (client: QueryClient) => {
    for (const key of [...affected, ...unaffected]) seedQuery(client, key)
  }

  describe.each(mutations)('$name', ({ hook, variables, service, expectedArgs, key }) => {
    it('calls the service with the mapped arguments', async () => {
      service.mockResolvedValue(apiResponse([instance1]))
      const { result } = renderHookWithClient(() => hook())

      await act(async () => {
        await result.current.mutateAsync(variables as never)
      })

      expect(argsOf(service)?.slice(0, expectedArgs.length)).toEqual(expectedArgs)
    })

    it('registers its mutation key', async () => {
      service.mockResolvedValue(apiResponse([instance1]))
      const { result, client } = renderHookWithClient(() => hook())

      await act(async () => {
        await result.current.mutateAsync(variables as never)
      })

      expect(mutationKeysInCache(client)).toContainEqual(key)
    })

    it('invalidates task instances and tasks on success, but not members, logs or task areas', async () => {
      service.mockResolvedValue(apiResponse([instance1]))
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

  it('refreshes a mounted instance list after a mutation', async () => {
    mocks.readTaskInstances
      .mockResolvedValueOnce(apiResponse([{ ...instance1, status: 'pending' }]))
      .mockResolvedValueOnce(apiResponse([{ ...instance1, status: 'completed' }]))
    mocks.completeTaskInstance.mockResolvedValue(apiResponse([instance1]))
    const { result } = renderHookWithClient(() => ({
      list: useReadTaskInstances(listParams('a')),
      complete: useCompleteTaskInstance(),
    }))
    await waitFor(() => expect(result.current.list.data?.taskInstances[0]).toMatchObject({ status: 'pending' }))

    await act(async () => {
      await result.current.complete.mutateAsync({ id: 'ti1', request } as never)
    })

    await waitFor(() => expect(result.current.list.data?.taskInstances[0]).toMatchObject({ status: 'completed' }))
  })
})
