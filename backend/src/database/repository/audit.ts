import { and, desc, eq } from 'drizzle-orm'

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
}
