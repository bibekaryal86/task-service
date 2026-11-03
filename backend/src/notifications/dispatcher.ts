// dispatcher.ts
import { backoffMs, CATCH_UP_MS, STALE_PENDING_MS } from '@/config/notification'
import { logger } from '@/lib/logger'
import type { Candidate, NotificationDispatchRepository } from '@/notifications/dispatch.repository'
import { EmailSendError, type EmailSender } from '@/notifications/emailSender'
import { buildReminder } from '@/notifications/reminder'
import { notificationFireTime } from '@/notifications/schedule'

const CONCURRENCY = 5

export function isDue(c: Candidate, now: Date): boolean {
  const fireAt = notificationFireTime(c.dueDate, c.leadTime, c.sendTime, c.recipientTimezone)
  if (!fireAt) {
    logger.warn({ configId: c.configId.toString(), leadTime: c.leadTime }, 'Unusable lead time or timezone, skipping')
    return false
  }
  if (fireAt > now) return false

  if (!c.log) return now.getTime() - fireAt.getTime() <= CATCH_UP_MS

  const sinceLastAttempt = now.getTime() - c.log.sentAt.getTime()
  if (c.log.status === 'failed') return sinceLastAttempt >= backoffMs(c.log.attemptCount)
  if (c.log.status === 'pending') return sinceLastAttempt >= STALE_PENDING_MS
  return false
}

export class NotificationDispatcher {
  constructor(
    private readonly repo: NotificationDispatchRepository,
    private readonly sender: EmailSender,
  ) {}

  async run(now = new Date()) {
    const { cancelled, abandoned } = await this.repo.sweep(now)
    const candidates = await this.repo.readCandidates(now)
    const due = candidates.filter((c) => isDue(c, now))

    const stats = { sent: 0, failed: 0, skipped: 0 }
    for (let i = 0; i < due.length; i += CONCURRENCY) {
      await Promise.all(due.slice(i, i + CONCURRENCY).map((c) => this.deliver(c, stats)))
    }
    return { candidates: candidates.length, due: due.length, cancelled, abandoned, ...stats }
  }

  private async deliver(c: Candidate, stats: { sent: number; failed: number; skipped: number }) {
    const message = buildReminder(c)
    let logId: bigint | null = null
    try {
      logId = await this.repo.claim(c, message.subject, new Date())
      if (logId === null) {
        stats.skipped++ // another worker got it first
        return
      }
      const { providerResponse } = await this.sender.send(message)
      await this.repo.markSent(logId, providerResponse, new Date())
      stats.sent++
    } catch (err) {
      stats.failed++
      const ids = { instanceId: c.instanceId.toString(), configId: c.configId.toString() }
      logger.warn({ err, ...ids }, 'Notification failed')
      if (logId !== null) {
        const providerResponse = err instanceof EmailSendError ? (err.providerResponse ?? null) : null
        const message = err instanceof Error ? err.message : 'Unknown error'
        await this.repo
          .markFailed(logId, message, providerResponse, new Date())
          .catch((e) => logger.error({ err: e, ...ids }, 'Could not record failure'))
      }
    }
  }
}
