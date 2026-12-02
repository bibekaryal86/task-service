import type { ApiResponse } from 'task-service-common'

import { apiHelperCore } from '@/utils'

export const refService = {
  readTaskAreas: async (): Promise<ApiResponse<string>> => {
    return apiHelperCore.get<ApiResponse<string>>('/v1/tasks/task-areas')
  },
}
