import { useQuery } from '@tanstack/react-query'

import { membersService } from '@/services'

export const useReadMembers = () =>
  useQuery({
    queryKey: ['members'],
    queryFn: () => membersService.readMembers(),
    select: (response) => ({
      members: response.data,
      errMsg: response.metadata.responseStatusInfo.errMsg ?? null,
    }),
    staleTime: 60_000,
  })
