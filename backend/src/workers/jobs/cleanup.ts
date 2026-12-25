import type { NotificationLogsRepository } from '@/api/notificationLogs/notificationLogs.repository'
import type { AuditLogsRepository } from '@/database/repository/audit'

/** Deletes old audit rows and notification logs, to keep the database within the free tier. */
export async function cleanupJob(
  auditRepo: AuditLogsRepository,
  notificationLogsRepo: NotificationLogsRepository,
  daysToKeep: number,
) {
  const auditLogs = await auditRepo.cleanup(daysToKeep)
  const notificationLogs = await notificationLogsRepo.cleanup(daysToKeep)
  return { auditLogs, notificationLogs }
}
