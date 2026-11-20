import { and, desc, eq, lt } from 'drizzle-orm'
import { PAGE_DEFAULT_LIMIT, PAGE_MAX_LIMIT, PAGE_MIN_DEFAULT } from 'task-service-common'

import { db } from '@/database/drizzle'
import { type AuditLog, auditLogs } from '@/database/schema'
import type { PaginatedResult } from '@/types'

export class AuditLogsRepository {
  constructor(private readonly database: typeof db = db) {}

  async readByRecord(
    tableName: string,
    recordId: bigint,
    pageNumber = PAGE_MIN_DEFAULT,
    perPage = PAGE_DEFAULT_LIMIT,
  ): Promise<PaginatedResult<AuditLog>> {
    pageNumber = Math.max(PAGE_MIN_DEFAULT, pageNumber)
    perPage = Math.min(Math.max(PAGE_MIN_DEFAULT, perPage), PAGE_MAX_LIMIT)

    const where = and(eq(auditLogs.tableName, tableName), eq(auditLogs.recordId, recordId))

    const [totalItems, content] = await Promise.all([
      this.database.$count(auditLogs, where),
      this.database
        .select()
        .from(auditLogs)
        .where(where)
        .orderBy(desc(auditLogs.changedAt), desc(auditLogs.id)) // newest first, id as tiebreaker
        .limit(perPage)
        .offset((pageNumber - 1) * perPage),
    ])

    const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / perPage)
    return { content, pagination: { totalItems, totalPages, pageNumber, perPage } }
  }

  async cleanup(numberOfDaysOfAuditToKeep: number): Promise<number> {
    const cutoff = new Date(Date.now() - numberOfDaysOfAuditToKeep * 86_400_000)
    const deleted = await this.database
      .delete(auditLogs)
      .where(lt(auditLogs.changedAt, cutoff))
      .returning({ id: auditLogs.id })
    return deleted.length
  }
}
