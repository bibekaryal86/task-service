import { and, desc, eq, gte, lt, lte, type SQL } from 'drizzle-orm'

import type { NotificationLog, NotificationLogFilter } from '@/api/notificationLogs/notificationLogs.types'
import { db } from '@/database/drizzle'
import { notificationLogs } from '@/database/schema'
import type { PaginatedResult } from '@/types'

export class NotificationLogsRepository {
  constructor(private readonly database: typeof db = db) {}

  async read(
    pageNumber: number,
    perPage: number,
    filter: NotificationLogFilter = {},
  ): Promise<PaginatedResult<NotificationLog>> {
    pageNumber = Math.max(1, pageNumber)
    perPage = Math.max(1, perPage)

    const conditions: SQL[] = []
    if (filter.taskId !== undefined) conditions.push(eq(notificationLogs.taskId, filter.taskId))
    if (filter.taskInstanceId !== undefined) conditions.push(eq(notificationLogs.taskInstanceId, filter.taskInstanceId))
    if (filter.notificationConfigId !== undefined)
      conditions.push(eq(notificationLogs.notificationConfigId, filter.notificationConfigId))
    if (filter.recipientMemberId !== undefined)
      conditions.push(eq(notificationLogs.recipientMemberId, filter.recipientMemberId))
    if (filter.type !== undefined) conditions.push(eq(notificationLogs.notificationType, filter.type))
    if (filter.status !== undefined) conditions.push(eq(notificationLogs.status, filter.status))
    if (filter.sentFrom !== undefined) conditions.push(gte(notificationLogs.sentAt, filter.sentFrom))
    if (filter.sentTo !== undefined) conditions.push(lte(notificationLogs.sentAt, filter.sentTo))
    const where = conditions.length > 0 ? and(...conditions) : undefined

    const [totalItems, data] = await Promise.all([
      this.database.$count(notificationLogs, where),
      this.database
        .select()
        .from(notificationLogs)
        .where(where)
        .orderBy(desc(notificationLogs.sentAt), desc(notificationLogs.id)) // newest first, id breaks ties
        .limit(perPage)
        .offset((pageNumber - 1) * perPage),
    ])

    const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / perPage)

    return {
      content: data,
      pagination: { totalItems, totalPages, pageNumber, perPage },
    }
  }

  async readOne(id: bigint): Promise<NotificationLog | null> {
    const [log] = await this.database.select().from(notificationLogs).where(eq(notificationLogs.id, id)).limit(1)
    return log ?? null
  }

  async cleanup(numberOfDaysOfAuditToKeep: number): Promise<number> {
    if (!Number.isFinite(numberOfDaysOfAuditToKeep) || numberOfDaysOfAuditToKeep < 0) {
      throw new RangeError('numberOfDaysOfAuditToKeep must be a non-negative finite number')
    }

    const cutoff = new Date(Date.now() - numberOfDaysOfAuditToKeep * 86_400_000)
    const deleted = await this.database
      .delete(notificationLogs)
      .where(lt(notificationLogs.sentAt, cutoff))
      .returning({ id: notificationLogs.id })

    return deleted.length
  }
}
