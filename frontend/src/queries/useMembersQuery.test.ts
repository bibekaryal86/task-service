import { act, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  membersQueryKeys,
  useCreateMember,
  useDeleteMember,
  useReadMember,
  useReadMembers,
  useUpdateMember,
} from './useMembersQuery'

import { isInvalidated, renderHookWithClient, seedQuery } from '@/tests'

const mocks = vi.hoisted(() => ({
  readMembers: vi.fn(),
  readMember: vi.fn(),
  createMember: vi.fn(),
  updateMember: vi.fn(),
  deleteMember: vi.fn(),
}))
vi.mock('@/services', () => ({ membersService: mocks }))

const alice = { id: 'm1', name: 'Alice' }
const bob = { id: 'm2', name: 'Bob' }
const apiResponse = <T>(data: T[]) => ({ data, metadata: { responsePageInfo: { page: 1, total: data.length } } })
const request = { name: 'Alice' } as never

// mutationFn may receive extra arguments from the library, so assert on the leading arguments only.
const argsOf = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls[0]

beforeEach(() => {
  vi.resetAllMocks()
})

describe('membersQueryKeys', () => {
  it('prefixes list and detail keys with the root, so one invalidation covers both', () => {
    expect(membersQueryKeys.lists().slice(0, 1)).toEqual(membersQueryKeys.all)
    expect(membersQueryKeys.detail('m1', false).slice(0, 1)).toEqual(membersQueryKeys.all)
  })

  it('keys a detail by id and includeHistory', () => {
    expect(membersQueryKeys.detail('m1', true)).not.toEqual(membersQueryKeys.detail('m1', false))
    expect(membersQueryKeys.detail('m1', true)).not.toEqual(membersQueryKeys.detail('m2', true))
  })
})

describe('useReadMembers', () => {
  it('exposes the members as { members }', async () => {
    mocks.readMembers.mockResolvedValue(apiResponse([alice, bob]))

    const { result } = renderHookWithClient(() => useReadMembers())

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual({ members: [alice, bob] })
  })

  it('reads every page', async () => {
    const page = (data: unknown[]) => ({ data, metadata: { responsePageInfo: { totalPages: 2 } } })
    mocks.readMembers.mockResolvedValueOnce(page([alice])).mockResolvedValueOnce(page([bob]))

    const { result } = renderHookWithClient(() => useReadMembers())

    await waitFor(() => expect(result.current.data).toEqual({ members: [alice, bob] }))
    expect(mocks.readMembers.mock.calls.map(([params]) => params)).toEqual([1, 2].map((n) => ({ page: n, limit: 250 })))
  })

  it('caches the plain member array under the list key', async () => {
    mocks.readMembers.mockResolvedValue(apiResponse([alice, bob]))

    const { result, client } = renderHookWithClient(() => useReadMembers())
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(client.getQueryData(membersQueryKeys.lists())).toEqual([alice, bob])
  })

  it('does not refetch for a second consumer while the data is fresh', async () => {
    mocks.readMembers.mockResolvedValue(apiResponse([alice]))
    const first = renderHookWithClient(() => useReadMembers())
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true))

    const second = renderHookWithClient(() => useReadMembers(), { client: first.client })

    await waitFor(() => expect(second.result.current.isSuccess).toBe(true))
    expect(mocks.readMembers).toHaveBeenCalledTimes(1)
  })

  it('surfaces a failed request as an error state', async () => {
    mocks.readMembers.mockRejectedValue(new Error('boom'))

    const { result } = renderHookWithClient(() => useReadMembers())

    await waitFor(() => expect(result.current.isError).toBe(true))
  })
})

describe('useReadMember', () => {
  it('fetches one member by id and exposes the first result as { member }', async () => {
    mocks.readMember.mockResolvedValue(apiResponse([alice]))

    const { result } = renderHookWithClient(() => useReadMember('m1', true))

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(mocks.readMember).toHaveBeenCalledWith('m1', true)
    expect(result.current.data).toEqual({ member: alice })
  })

  it('caches with and without history separately', async () => {
    mocks.readMember.mockResolvedValue(apiResponse([alice]))
    const first = renderHookWithClient(() => useReadMember('m1', false))
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true))

    const second = renderHookWithClient(() => useReadMember('m1', true), { client: first.client })

    await waitFor(() => expect(second.result.current.isSuccess).toBe(true))
    expect(mocks.readMember).toHaveBeenCalledTimes(2)
  })

  it('fetches again when the id changes', async () => {
    mocks.readMember.mockImplementation(async (id: string) => apiResponse([id === 'm1' ? alice : bob]))
    const { result, rerender } = renderHookWithClient((id: string) => useReadMember(id, false), {
      initialProps: 'm1',
    })
    await waitFor(() => expect(result.current.data).toEqual({ member: alice }))

    rerender('m2')

    await waitFor(() => expect(result.current.data).toEqual({ member: bob }))
  })

  // The query function returns response.data[0]. When the member does not exist that is undefined, which React Query
  // treats as an error. Unlike useReadTask there is no explicit "not found" message, so the error text is generic.
  it('ends in an error state when the member does not exist', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.readMember.mockResolvedValue(apiResponse([]))

    const { result } = renderHookWithClient(() => useReadMember('missing', false))

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.error).toBeInstanceOf(Error)
    expect(result.current.error?.message).toMatch(/undefined/i)
  })
})

describe('member mutations', () => {
  const mutations = [
    {
      name: 'useCreateMember',
      hook: useCreateMember,
      variables: request,
      service: mocks.createMember,
      expectedArgs: [request],
    },
    {
      name: 'useUpdateMember',
      hook: useUpdateMember,
      variables: { id: 'm1', payload: request },
      service: mocks.updateMember,
      expectedArgs: ['m1', request],
    },
    {
      name: 'useDeleteMember',
      hook: useDeleteMember,
      variables: { id: 'm1' },
      service: mocks.deleteMember,
      expectedArgs: ['m1'],
    },
  ]

  const seedFamilies = (client: Parameters<typeof seedQuery>[0]) => {
    seedQuery(client, membersQueryKeys.lists())
    seedQuery(client, membersQueryKeys.detail('m1', false))
    seedQuery(client, ['tasks', 'list'])
  }

  describe.each(mutations)('$name', ({ hook, variables, service, expectedArgs }) => {
    it('calls the service with the mapped arguments', async () => {
      service.mockResolvedValue(apiResponse([alice]))
      const { result } = renderHookWithClient(() => hook())

      await act(async () => {
        await result.current.mutateAsync(variables as never)
      })

      expect(argsOf(service)?.slice(0, expectedArgs.length)).toEqual(expectedArgs)
    })

    it('invalidates every member query, and nothing else, on success', async () => {
      service.mockResolvedValue(apiResponse([alice]))
      const { result, client } = renderHookWithClient(() => hook())
      seedFamilies(client)

      await act(async () => {
        await result.current.mutateAsync(variables as never)
      })

      expect(isInvalidated(client, membersQueryKeys.lists())).toBe(true)
      expect(isInvalidated(client, membersQueryKeys.detail('m1', false))).toBe(true)
      expect(isInvalidated(client, ['tasks', 'list'])).toBe(false)
    })

    it('invalidates nothing when the request fails', async () => {
      service.mockRejectedValue(new Error('nope'))
      const { result, client } = renderHookWithClient(() => hook())
      seedFamilies(client)

      await act(async () => {
        await expect(result.current.mutateAsync(variables as never)).rejects.toThrow('nope')
      })

      expect(isInvalidated(client, membersQueryKeys.lists())).toBe(false)
      expect(isInvalidated(client, membersQueryKeys.detail('m1', false))).toBe(false)
    })
  })

  it('refreshes a mounted members list after a mutation', async () => {
    mocks.readMembers.mockResolvedValueOnce(apiResponse([alice])).mockResolvedValueOnce(apiResponse([alice, bob]))
    mocks.createMember.mockResolvedValue(apiResponse([bob]))
    const { result } = renderHookWithClient(() => ({ list: useReadMembers(), create: useCreateMember() }))
    await waitFor(() => expect(result.current.list.data?.members).toHaveLength(1))

    await act(async () => {
      await result.current.create.mutateAsync(request)
    })

    await waitFor(() => expect(result.current.list.data?.members).toHaveLength(2))
    expect(mocks.readMembers).toHaveBeenCalledTimes(2)
  })
})
