import { and, desc, eq, lt } from 'drizzle-orm'

import { db } from '@/database/drizzle'
import { type AuditLog, auditLogs } from '@/database/schema'

export class AuditLogsRepository {
  constructor(private readonly database: typeof db = db) {}

  async readByRecord(tableName: string, recordId: bigint, limit = 50): Promise<AuditLog[]> {
    return this.database
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.tableName, tableName), eq(auditLogs.recordId, recordId)))
      .orderBy(desc(auditLogs.changedAt), desc(auditLogs.id)) // newest first, id as tiebreaker
      .limit(limit)
  }

  async cleanup(numberOfDaysOfAuditToKeep: number): Promise<number> {
    if (!Number.isFinite(numberOfDaysOfAuditToKeep) || numberOfDaysOfAuditToKeep < 0) {
      throw new RangeError('numberOfDaysOfAuditToKeep must be a non-negative finite number')
    }

    const cutoff = new Date(Date.now() - numberOfDaysOfAuditToKeep * 86_400_000)
    const deleted = await this.database
      .delete(auditLogs)
      .where(lt(auditLogs.changedAt, cutoff))
      .returning({ id: auditLogs.id })

    return deleted.length
  }
}
