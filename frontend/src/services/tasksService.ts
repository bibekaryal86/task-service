import type {
  ApiResponse,
  NotificationConfigCreateRequest,
  NotificationConfigDto,
  NotificationConfigUpdateRequest,
  PaginationQuery,
  TaskCreateRequest,
  TaskDto,
  TaskItemCreateRequest,
  TaskItemDto,
  TaskItemUpdateRequest,
  TaskQuery,
  TaskUpdateRequest,
} from 'task-service-common'

import { apiHelperCore } from '@/utils'

export const tasksService = {
  createTask: async (request: TaskCreateRequest): Promise<ApiResponse<TaskDto>> => {
    return await apiHelperCore.post<ApiResponse<TaskDto>>('/v1/tasks', request)
  },

  readTasks: async (params: PaginationQuery): Promise<ApiResponse<TaskDto>> => {
    return await apiHelperCore.get<ApiResponse<TaskDto>, PaginationQuery>('/v1/tasks', params)
  },

  readTask: async (id: string, params: TaskQuery): Promise<ApiResponse<TaskDto>> => {
    return await apiHelperCore.get<ApiResponse<TaskDto>, TaskQuery>(`/v1/tasks/${id}`, params)
  },

  updateTask: async (id: string, request: TaskUpdateRequest): Promise<ApiResponse<TaskDto>> => {
    return await apiHelperCore.patch<ApiResponse<TaskDto>>(`/v1/tasks/${id}`, request)
  },

  deleteTask: async (id: string): Promise<ApiResponse<TaskDto>> => {
    return await apiHelperCore.delete<ApiResponse<TaskDto>>(`/v1/tasks/${id}`)
  },

  createTaskItem: async (taskId: string, request: TaskItemCreateRequest): Promise<ApiResponse<TaskItemDto>> => {
    return await apiHelperCore.post<ApiResponse<TaskItemDto>>(`/v1/tasks/${taskId}/items`, request)
  },

  updateTaskItem: async (
    taskId: string,
    itemId: string,
    request: TaskItemUpdateRequest,
  ): Promise<ApiResponse<TaskItemDto>> => {
    return await apiHelperCore.patch<ApiResponse<TaskItemDto>>(`/v1/tasks/${taskId}/items/${itemId}`, request)
  },

  deleteTaskItem: async (taskId: string, itemId: string): Promise<ApiResponse<TaskItemDto>> => {
    return await apiHelperCore.delete<ApiResponse<TaskItemDto>>(`/v1/tasks/${taskId}/items/${itemId}`)
  },

  createNotificationConfig: async (
    taskId: string,
    request: NotificationConfigCreateRequest,
  ): Promise<ApiResponse<NotificationConfigDto>> => {
    return await apiHelperCore.post<ApiResponse<NotificationConfigDto>>(
      `/v1/tasks/${taskId}/notification-configs`,
      request,
    )
  },

  updateNotificationConfig: async (
    taskId: string,
    configId: string,
    request: NotificationConfigUpdateRequest,
  ): Promise<ApiResponse<NotificationConfigDto>> => {
    return await apiHelperCore.patch<ApiResponse<NotificationConfigDto>>(
      `/v1/tasks/${taskId}/notification-configs/${configId}`,
      request,
    )
  },
}
