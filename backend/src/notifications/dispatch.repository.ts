import { and, asc, eq, gte, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm'
import type { NotificationStatus } from 'task-service-common'

import { MAX_ATTEMPTS, STALE_PENDING_MS } from '@/config/notification'
import { db } from '@/database/drizzle'
import { members, notificationConfigs, notificationLogs, taskInstances, tasks } from '@/database/schema'

export interface Candidate {
  instanceId: bigint
  taskId: bigint
  taskTitle: string
  dueDate: Date
  configId: bigint
  leadTime: string
  sendTime: string
  recipientId: bigint
  recipientEmail: string
  recipientTimezone: string
  log: { id: bigint; status: NotificationStatus; attemptCount: number; sentAt: Date } | null
}

const DAY = 86_400_000

export class NotificationDispatchRepository {
  constructor(private readonly database: typeof db = db) {}

  /** Cheap prefilter. The exact fire time is computed in code, so the due-date window is generous:
   *  two days on top of the lead time covers the send time, the recipient's timezone and DST. */
  async readCandidates(now: Date, limit = 1000): Promise<Candidate[]> {
    const rows = await this.database
      .select({
        instanceId: taskInstances.id,
        taskId: taskInstances.taskId,
        taskTitle: tasks.title,
        dueDate: taskInstances.dueDate,
        configId: notificationConfigs.id,
        leadTime: notificationConfigs.leadTime,
        sendTime: notificationConfigs.sendTime,
        recipientId: members.id,
        recipientEmail: members.email,
        recipientNotificationEmail: members.notificationEmail,
        recipientTimezone: members.timezone,
        logId: notificationLogs.id,
        logStatus: notificationLogs.status,
        logAttempts: notificationLogs.attemptCount,
        logSentAt: notificationLogs.sentAt,
      })
      .from(taskInstances)
      .innerJoin(tasks, eq(tasks.id, taskInstances.taskId))
      .innerJoin(
        notificationConfigs,
        and(eq(notificationConfigs.taskId, taskInstances.taskId), eq(notificationConfigs.isActive, true)),
      )
      .innerJoin(members, eq(members.id, taskInstances.assignedTo))
      .leftJoin(
        notificationLogs,
        and(
          eq(notificationLogs.taskInstanceId, taskInstances.id),
          eq(notificationLogs.notificationConfigId, notificationConfigs.id),
          eq(notificationLogs.notificationType, 'automatic'),
        ),
      )
      .where(
        and(
          eq(taskInstances.status, 'pending'),
          eq(tasks.isActive, true),
          gte(taskInstances.dueDate, new Date(now.getTime() - 2 * DAY)),
          sql`${taskInstances.dueDate} <= ${now.toISOString()}::timestamptz + ${notificationConfigs.leadTime} + interval '2 days'`,
          or(
            isNull(notificationLogs.id),
            and(
              inArray(notificationLogs.status, ['failed', 'pending']),
              lt(notificationLogs.attemptCount, MAX_ATTEMPTS),
            ),
          ),
        ),
      )
      .orderBy(asc(taskInstances.dueDate), asc(taskInstances.id))
      .limit(limit)

    return rows.map((r) => ({
      instanceId: r.instanceId,
      taskId: r.taskId,
      taskTitle: r.taskTitle,
      dueDate: r.dueDate,
      configId: r.configId,
      leadTime: r.leadTime,
      sendTime: r.sendTime,
      recipientId: r.recipientId,
      recipientEmail: r.recipientNotificationEmail ?? r.recipientEmail,
      recipientTimezone: r.recipientTimezone,
      log:
        r.logId !== null && r.logStatus !== null && r.logAttempts !== null && r.logSentAt !== null
          ? { id: r.logId, status: r.logStatus, attemptCount: r.logAttempts, sentAt: r.logSentAt }
          : null,
    }))
  }

  /**
   * Atomic claim. New reminder: the partial unique index lets only one insert win.
   * Retry: only succeeds if the row is still in the state we read (status and attempt count).
   */
  async claim(c: Candidate, subject: string, now: Date): Promise<bigint | null> {
    if (!c.log) {
      const [row] = await this.database
        .insert(notificationLogs)
        .values({
          notificationConfigId: c.configId,
          taskId: c.taskId,
          taskInstanceId: c.instanceId,
          notificationType: 'automatic',
          recipientMemberId: c.recipientId,
          status: 'pending',
          messageDetails: subject,
          attemptCount: 1,
          sentAt: now,
        })
        .onConflictDoNothing()
        .returning({ id: notificationLogs.id })
      return row?.id ?? null
    }

    const [row] = await this.database
      .update(notificationLogs)
      .set({
        status: 'pending',
        attemptCount: c.log.attemptCount + 1,
        sentAt: now,
        errorDetails: null,
        messageDetails: subject,
      })
      .where(
        and(
          eq(notificationLogs.id, c.log.id),
          eq(notificationLogs.status, c.log.status),
          eq(notificationLogs.attemptCount, c.log.attemptCount),
        ),
      )
      .returning({ id: notificationLogs.id })
    return row?.id ?? null
  }

  async markSent(id: bigint, providerResponse: string, now: Date): Promise<void> {
    await this.database
      .update(notificationLogs)
      .set({ status: 'sent', providerResponse, errorDetails: null, sentAt: now })
      .where(eq(notificationLogs.id, id))
  }

  async markFailed(id: bigint, errorDetails: string, providerResponse: string | null, now: Date): Promise<void> {
    await this.database
      .update(notificationLogs)
      .set({ status: 'failed', errorDetails: errorDetails.slice(0, 2000), providerResponse, sentAt: now })
      .where(eq(notificationLogs.id, id))
  }

  /** Housekeeping, run before each dispatch. */
  async sweep(now: Date): Promise<{ cancelled: number; abandoned: number }> {
    const cancelled = await this.database
      .update(notificationLogs)
      .set({ status: 'cancelled' })
      .where(
        and(
          eq(notificationLogs.notificationType, 'automatic'),
          inArray(notificationLogs.status, ['pending', 'failed']),
          lt(notificationLogs.attemptCount, MAX_ATTEMPTS),
          inArray(
            notificationLogs.taskInstanceId,
            this.database
              .select({ id: taskInstances.id })
              .from(taskInstances)
              .where(ne(taskInstances.status, 'pending')),
          ),
        ),
      )
      .returning({ id: notificationLogs.id })

    // A claim at the attempt limit whose worker died: nothing will ever finish it.
    const abandoned = await this.database
      .update(notificationLogs)
      .set({ status: 'failed', errorDetails: 'Worker stopped before the send finished' })
      .where(
        and(
          eq(notificationLogs.notificationType, 'automatic'),
          eq(notificationLogs.status, 'pending'),
          gte(notificationLogs.attemptCount, MAX_ATTEMPTS),
          lt(notificationLogs.sentAt, new Date(now.getTime() - STALE_PENDING_MS)),
        ),
      )
      .returning({ id: notificationLogs.id })

    return { cancelled: cancelled.length, abandoned: abandoned.length }
  }

  async createManual(
    taskId: bigint,
    instanceId: bigint,
    recipientId: bigint,
    subject: string,
    now: Date,
  ): Promise<bigint> {
    const [row] = await this.database
      .insert(notificationLogs)
      .values({
        notificationConfigId: null,
        taskId,
        taskInstanceId: instanceId,
        notificationType: 'manual',
        recipientMemberId: recipientId,
        status: 'pending',
        messageDetails: subject,
        attemptCount: 1,
        sentAt: now,
      })
      .returning({ id: notificationLogs.id })
    if (!row) throw new Error('Failed to create notification log')
    return row.id
  }

  /** Failed attempts don't count, so a failed send can be retried straight away. */
  async hasRecentManual(instanceId: bigint, recipientId: bigint, since: Date): Promise<boolean> {
    const n = await this.database.$count(
      notificationLogs,
      and(
        eq(notificationLogs.notificationType, 'manual'),
        eq(notificationLogs.taskInstanceId, instanceId),
        eq(notificationLogs.recipientMemberId, recipientId),
        gte(notificationLogs.sentAt, since),
        ne(notificationLogs.status, 'failed'),
      ),
    )
    return n > 0
  }
}
