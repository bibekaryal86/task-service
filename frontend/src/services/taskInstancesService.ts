import type {
  ApiResponse,
  TaskInstanceCompleteRequest,
  TaskInstanceCreateRequest,
  TaskInstanceDto,
  TaskInstanceNotifyRequest,
  TaskInstanceQuery,
  TaskInstancesQuery,
  TaskInstanceUpdateRequest,
} from 'task-service-common'

import { apiHelperCore } from '@/utils'

export const taskInstancesService = {
  createTaskInstance: async (request: TaskInstanceCreateRequest): Promise<ApiResponse<TaskInstanceDto>> => {
    return await apiHelperCore.post<ApiResponse<TaskInstanceDto>>('/v1/task-instances', request)
  },

  readTaskInstances: async (params: TaskInstancesQuery): Promise<ApiResponse<TaskInstanceDto>> => {
    return await apiHelperCore.get<ApiResponse<TaskInstanceDto>, TaskInstancesQuery>('/v1/task-instances', params)
  },

  readTaskInstance: async (id: string, params: TaskInstanceQuery): Promise<ApiResponse<TaskInstanceDto>> => {
    return await apiHelperCore.get<ApiResponse<TaskInstanceDto>, TaskInstanceQuery>(`/v1/task-instances/${id}`, params)
  },

  updateTaskInstance: async (id: string, request: TaskInstanceUpdateRequest): Promise<ApiResponse<TaskInstanceDto>> => {
    return await apiHelperCore.patch<ApiResponse<TaskInstanceDto>>(`/v1/task-instances/${id}`, request)
  },

  completeTaskInstance: async (
    id: string,
    request: TaskInstanceCompleteRequest,
  ): Promise<ApiResponse<TaskInstanceDto>> => {
    return await apiHelperCore.patch<ApiResponse<TaskInstanceDto>>(`/v1/task-instances/${id}/complete`, request)
  },

  skipTaskInstance: async (id: string): Promise<ApiResponse<TaskInstanceDto>> => {
    return await apiHelperCore.patch<ApiResponse<TaskInstanceDto>>(`/v1/task-instances/${id}/skip`, {})
  },

  reopenTaskInstance: async (id: string): Promise<ApiResponse<TaskInstanceDto>> => {
    return await apiHelperCore.patch<ApiResponse<TaskInstanceDto>>(`/v1/task-instances/${id}/reopen`, {})
  },

  deleteTaskInstance: async (id: string): Promise<ApiResponse<TaskInstanceDto>> => {
    return await apiHelperCore.delete<ApiResponse<TaskInstanceDto>>(`/v1/task-instances/${id}`)
  },

  notifyTaskInstance: async (id: string, request: TaskInstanceNotifyRequest): Promise<ApiResponse<TaskInstanceDto>> => {
    return await apiHelperCore.post<ApiResponse<TaskInstanceDto>>(`/v1/task-instances/${id}/notify`, request)
  },

  completeTaskInstanceItem: async (instanceId: string, itemId: string): Promise<ApiResponse<TaskInstanceDto>> => {
    return await apiHelperCore.patch<ApiResponse<TaskInstanceDto>>(
      `/v1/task-instances/${instanceId}/items/${itemId}/complete`,
      {},
    )
  },

  reopenTaskInstanceItem: async (instanceId: string, itemId: string): Promise<ApiResponse<TaskInstanceDto>> => {
    return await apiHelperCore.patch<ApiResponse<TaskInstanceDto>>(
      `/v1/task-instances/${instanceId}/items/${itemId}/reopen`,
      {},
    )
  },
}
