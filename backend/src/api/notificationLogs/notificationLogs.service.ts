import type { NotificationLogsRepository } from '@/api/notificationLogs/notificationLogs.repository'
import type { NotificationLog, NotificationLogFilter } from '@/api/notificationLogs/notificationLogs.types'
import type { PaginatedResult } from '@/types'

export class NotificationLogsService {
  constructor(private readonly repo: NotificationLogsRepository) {}

  async readLogs(
    pageNumber: number,
    perPage: number,
    filter: NotificationLogFilter = {},
  ): Promise<PaginatedResult<NotificationLog>> {
    return this.repo.read(pageNumber, perPage, filter)
  }
}
