import { describe, expect, it, vi } from 'vitest'

import { queryClient, useInvalidateQueryKeys } from './queryClient'
import { membersQueryKeys } from './useMembersQuery'
import { notificationLogsQueryKeys } from './useNotificationLogsQuery'
import { refQueryKeys } from './useRefQuery'
import { taskInstancesQueryKeys } from './useTaskInstancesQuery'
import { tasksQueryKeys } from './useTasksQuery'

import { isInvalidated, renderHookWithClient, seedQuery } from '@/tests'

vi.mock('@/services', () => ({
  membersService: {},
  notificationLogsService: {},
  refService: {},
  taskInstancesService: {},
  tasksService: {},
}))

describe('queryClient defaults', () => {
  const defaults = queryClient.getDefaultOptions()

  it('retries failed queries once and never retries mutations', () => {
    expect(defaults.queries?.retry).toBe(1)
    expect(defaults.mutations?.retry).toBe(0)
  })

  it('refetches on reconnect but not on window focus', () => {
    expect(defaults.queries?.refetchOnReconnect).toBe(true)
    expect(defaults.queries?.refetchOnWindowFocus).toBe(false)
  })

  it('keeps data fresh for one minute and cached for five', () => {
    expect(defaults.queries?.staleTime).toBe(60_000)
    expect(defaults.queries?.gcTime).toBe(5 * 60_000)
  })
})

describe('useInvalidateQueryKeys', () => {
  const families = [
    ['tasks', tasksQueryKeys.list({ page: 1 } as never)],
    ['task instances', taskInstancesQueryKeys.list({ page: 1 } as never)],
    ['notification logs', notificationLogsQueryKeys.list()],
    ['members', membersQueryKeys.lists()],
    ['reference data', refQueryKeys.taskAreas()],
  ] as const

  it.each(families)('invalidates %s', (_name, key) => {
    const { result, client } = renderHookWithClient(() => useInvalidateQueryKeys())
    seedQuery(client, key)

    result.current()

    expect(isInvalidated(client, key)).toBe(true)
  })

  it('leaves unrelated queries alone', () => {
    const { result, client } = renderHookWithClient(() => useInvalidateQueryKeys())
    seedQuery(client, ['something-else'])

    result.current()

    expect(isInvalidated(client, ['something-else'])).toBe(false)
  })
})
