import type {
  ApiResponse,
  MemberCreateRequest,
  MemberDto,
  MemberUpdateRequest,
  PaginationQuery,
} from 'task-service-common'

import { apiHelperCore } from '@/utils'

export const membersService = {
  createMember: async (memberRequest: MemberCreateRequest): Promise<ApiResponse<MemberDto>> => {
    return await apiHelperCore.post<ApiResponse<MemberDto>>('/v1/members', memberRequest)
  },

  readMembers: async (params: PaginationQuery): Promise<ApiResponse<MemberDto>> => {
    return apiHelperCore.get<ApiResponse<MemberDto>, PaginationQuery>('/v1/members', params)
  },

  readMember: async (id: string, includeHistory: boolean): Promise<ApiResponse<MemberDto>> => {
    return apiHelperCore.get<ApiResponse<MemberDto>>(`/v1/members/${id}`, { includeHistory })
  },

  updateMember: async (id: string, memberRequest: MemberUpdateRequest): Promise<ApiResponse<MemberDto>> => {
    return await apiHelperCore.patch<ApiResponse<MemberDto>>(`/v1/members/${id}`, memberRequest)
  },

  deleteMember: async (id: string): Promise<ApiResponse<MemberDto>> => {
    return await apiHelperCore.delete<ApiResponse<MemberDto>>(`/v1/members/${id}`)
  },
}
