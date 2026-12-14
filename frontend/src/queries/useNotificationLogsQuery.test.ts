import { waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { notificationLogsQueryKeys, useReadNotificationLogs } from './useNotificationLogsQuery'

import { renderHookWithClient } from '@/tests'

const mocks = vi.hoisted(() => ({ readNotificationLogs: vi.fn() }))
vi.mock('@/services', () => ({ notificationLogsService: mocks }))

const logs = [{ id: 'l1' }, { id: 'l2' }]
const pageInfo = { page: 1, limit: 10, total: 2 }
const response = { data: logs, metadata: { responsePageInfo: pageInfo } }
const params = (page: number) => ({ page, limit: 10 }) as never

beforeEach(() => {
  vi.resetAllMocks()
  mocks.readNotificationLogs.mockResolvedValue(response)
})

describe('notificationLogsQueryKeys', () => {
  it('treats missing params and empty params as the same cache entry', () => {
    expect(notificationLogsQueryKeys.list(undefined)).toEqual(notificationLogsQueryKeys.list({}))
  })

  it('puts distinct params under distinct keys', () => {
    expect(notificationLogsQueryKeys.list(params(1))).not.toEqual(notificationLogsQueryKeys.list(params(2)))
  })

  it('prefixes list keys with the family root', () => {
    expect(notificationLogsQueryKeys.list(params(1)).slice(0, 2)).toEqual(notificationLogsQueryKeys.lists())
    expect(notificationLogsQueryKeys.lists().slice(0, 1)).toEqual(notificationLogsQueryKeys.all)
  })
})

describe('useReadNotificationLogs', () => {
  it('exposes the logs and the page info', async () => {
    const { result } = renderHookWithClient(() => useReadNotificationLogs(params(1)))

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual({ logs, pageInfo })
  })

  it('passes the params to the service', async () => {
    const { result } = renderHookWithClient(() => useReadNotificationLogs(params(3)))

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(mocks.readNotificationLogs).toHaveBeenCalledWith(params(3))
  })

  it('works without params', async () => {
    const { result } = renderHookWithClient(() => useReadNotificationLogs())

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(mocks.readNotificationLogs).toHaveBeenCalledWith(undefined)
  })

  it('reuses the cache for equal params, even as a new object', async () => {
    const first = renderHookWithClient(() => useReadNotificationLogs(params(1)))
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true))

    const second = renderHookWithClient(() => useReadNotificationLogs(params(1)), { client: first.client })

    await waitFor(() => expect(second.result.current.isSuccess).toBe(true))
    expect(mocks.readNotificationLogs).toHaveBeenCalledTimes(1)
  })

  it('fetches again for different params', async () => {
    const first = renderHookWithClient(() => useReadNotificationLogs(params(1)))
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true))

    const second = renderHookWithClient(() => useReadNotificationLogs(params(2)), { client: first.client })

    await waitFor(() => expect(second.result.current.isSuccess).toBe(true))
    expect(mocks.readNotificationLogs).toHaveBeenCalledTimes(2)
  })

  it('switches to the new page when the params change', async () => {
    const { result, rerender } = renderHookWithClient((page: number) => useReadNotificationLogs(params(page)), {
      initialProps: 1,
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    rerender(2)

    await waitFor(() => expect(mocks.readNotificationLogs).toHaveBeenLastCalledWith(params(2)))
  })

  it('surfaces a failed request as an error state', async () => {
    mocks.readNotificationLogs.mockRejectedValue(new Error('boom'))

    const { result } = renderHookWithClient(() => useReadNotificationLogs())

    await waitFor(() => expect(result.current.isError).toBe(true))
  })
})
