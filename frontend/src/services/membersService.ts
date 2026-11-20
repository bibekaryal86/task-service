import type { ApiResponse, MemberDto } from 'task-service-common'

import { apiHelperCore } from '@/utils'

export const membersService = {
  readMembers: async (): Promise<ApiResponse<MemberDto>> => {
    return apiHelperCore.get<ApiResponse<MemberDto>>('/v1/members')
  },
}
