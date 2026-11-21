import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { MemberUpdateRequest } from 'task-service-common'

import { membersService } from '@/services'

// Query keys
export const membersQueryKeys = {
  all: ['members'] as const,

  lists: () => [...membersQueryKeys.all, 'list'] as const,

  details: () => [...membersQueryKeys.all, 'detail'] as const,

  detail: (id: string, includeHistory: boolean) => [...membersQueryKeys.details(), id, { includeHistory }] as const,
}

const membersReadQueries = {
  list: () =>
    queryOptions({
      queryKey: membersQueryKeys.lists(),
      queryFn: async () => {
        const response = await membersService.readMembers()
        return response.data
      },
      staleTime: 60_000,
    }),

  detail: (id: string, includeHistory: boolean) =>
    queryOptions({
      queryKey: membersQueryKeys.detail(id, includeHistory),
      queryFn: async () => {
        const response = await membersService.readMember(id, includeHistory)
        return response.data
      },
      staleTime: 60_000,
    }),
}

// Mutation hooks
export const useCreateMember = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: membersService.createMember,

    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: membersQueryKeys.all,
      }),
  })
}

export const useReadMembers = () =>
  useQuery({
    ...membersReadQueries.list(),
    select: (members) => ({ members }),
  })

export const useReadMember = (id: string, includeHistory: boolean) =>
  useQuery({
    ...membersReadQueries.detail(id, includeHistory),
    select: (member) => ({ member }),
  })

export const useUpdateMember = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: MemberUpdateRequest }) =>
      membersService.updateMember(id, payload),

    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: membersQueryKeys.all,
      }),
  })
}

export const useDeleteMember = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ id }: { id: string }) => membersService.deleteMember(id),

    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: membersQueryKeys.all,
      }),
  })
}
