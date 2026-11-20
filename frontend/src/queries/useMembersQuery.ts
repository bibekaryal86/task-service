import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { MemberUpdateRequest } from 'task-service-common'

import { membersService } from '@/services'

export const useCreateMember = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: membersService.createMember,

    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['members'],
      })
    },
  })
}

export const useReadMembers = () =>
  useQuery({
    queryKey: ['members'],
    queryFn: () => membersService.readMembers(),
    select: (response) => ({
      members: response.data,
    }),
    staleTime: 60_000,
  })

export const useUpdateMember = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: MemberUpdateRequest }) =>
      membersService.updateMember(id, payload),

    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['members'],
      })
    },
  })
}

export const useDeleteMember = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ id }: { id: string }) => membersService.deleteMember(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['members'] })
    },
  })
}
