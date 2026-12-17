import { waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { refQueryKeys, useReadTaskAreas } from './useRefQuery'

import { renderHookWithClient } from '@/tests'

// Hooks are tested at the service boundary. The services have their own wire-level tests in services.test.ts.
const mocks = vi.hoisted(() => ({ readTaskAreas: vi.fn() }))
vi.mock('@/services', () => ({ refService: mocks }))

const areas = ['kitchen', 'garden']
const apiResponse = (data: string[]) => ({ data, metadata: { responsePageInfo: { page: 1, total: data.length } } })

beforeEach(() => {
  vi.resetAllMocks()
})

describe('refQueryKeys', () => {
  it('prefixes task-areas with the ref root, so invalidating the root covers it', () => {
    expect(refQueryKeys.taskAreas().slice(0, refQueryKeys.all.length)).toEqual(refQueryKeys.all)
  })
})

describe('useReadTaskAreas', () => {
  it('exposes the areas as { taskAreas }', async () => {
    mocks.readTaskAreas.mockResolvedValue(apiResponse(areas))

    const { result } = renderHookWithClient(() => useReadTaskAreas())

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual({ taskAreas: areas })
    expect(mocks.readTaskAreas).toHaveBeenCalledTimes(1)
  })

  it('caches the full API response under the task-areas key', async () => {
    mocks.readTaskAreas.mockResolvedValue(apiResponse(areas))

    const { result, client } = renderHookWithClient(() => useReadTaskAreas())
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(client.getQueryData(refQueryKeys.taskAreas())).toEqual(apiResponse(areas))
  })

  it('does not refetch for a second consumer while the data is fresh', async () => {
    mocks.readTaskAreas.mockResolvedValue(apiResponse(areas))
    const first = renderHookWithClient(() => useReadTaskAreas())
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true))

    const second = renderHookWithClient(() => useReadTaskAreas(), { client: first.client })

    await waitFor(() => expect(second.result.current.isSuccess).toBe(true))
    expect(second.result.current.data).toEqual({ taskAreas: areas })
    expect(mocks.readTaskAreas).toHaveBeenCalledTimes(1)
  })

  it('surfaces a failed request as an error state', async () => {
    mocks.readTaskAreas.mockRejectedValue(new Error('boom'))

    const { result } = renderHookWithClient(() => useReadTaskAreas())

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.error).toEqual(new Error('boom'))
    expect(result.current.data).toBeUndefined()
  })
})
