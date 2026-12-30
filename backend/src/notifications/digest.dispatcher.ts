import { DateTime } from 'luxon'

import type { MembersRepository } from '@/api/members/members.repository'
import type { Member } from '@/api/members/members.types'
import { backoffMs, DIGEST_HOUR, DIGEST_UNTIL_HOUR, MAX_ATTEMPTS, STALE_PENDING_MS } from '@/config/notification'
import { logger } from '@/lib/logger'
import { buildDigest } from '@/notifications/digest'
import type { DigestAttempt, NotificationDispatchRepository } from '@/notifications/dispatch.repository'
import { EmailSendError, type EmailSender } from '@/notifications/emailSender'

const CONCURRENCY = 5

function canRetry(d: DigestAttempt, now: Date): boolean {
  if (d.attemptCount >= MAX_ATTEMPTS) return false
  const sinceLastAttempt = now.getTime() - d.sentAt.getTime()
  if (d.status === 'failed') return sinceLastAttempt >= backoffMs(d.attemptCount)
  if (d.status === 'pending') return sinceLastAttempt >= STALE_PENDING_MS
  return false
}

export class DigestDispatcher {
  constructor(
    private readonly membersRepo: MembersRepository,
    private readonly repo: NotificationDispatchRepository,
    private readonly sender: EmailSender,
  ) {}

  async run(now = new Date()) {
    const recipients = await this.membersRepo.readAll()
    const due = recipients.flatMap((recipient) => {
      const local = DateTime.fromJSDate(now, { zone: recipient.timezone })
      if (!local.isValid) {
        logger.warn({ memberId: recipient.id.toString() }, 'Unusable timezone, skipping')
        return []
      }
      return local.hour >= DIGEST_HOUR && local.hour < DIGEST_UNTIL_HOUR ? [{ recipient, local }] : []
    })

    const stats = { sent: 0, failed: 0 }
    for (let i = 0; i < due.length; i += CONCURRENCY) {
      await Promise.all(due.slice(i, i + CONCURRENCY).map((d) => this.deliver(d.recipient, d.local, now, stats)))
    }
    return { members: recipients.length, ...stats }
  }

  private async deliver(recipient: Member, local: DateTime<true>, now: Date, stats: { sent: number; failed: number }) {
    let logIds: bigint[] | null = null
    try {
      const start = local.startOf('day')
      const day = { from: start.toJSDate(), to: start.plus({ days: 1 }).toJSDate() }
      // Tasks added after the digest hour are left out, so they don't trigger an email later in the morning
      const tasks = await this.repo.readTasksDue(recipient.id, day, start.set({ hour: DIGEST_HOUR }).toJSDate())
      if (tasks.length === 0) return

      logIds = await this.repo.claimDigest(recipient.id, day, tasks, now, (d) => canRetry(d, now))
      if (logIds === null) return

      const { providerResponse } = await this.sender.send(buildDigest(recipient, tasks, local))
      await this.repo.markSent(logIds, providerResponse, now)
      stats.sent++
    } catch (err) {
      stats.failed++
      const memberId = recipient.id.toString()
      logger.warn({ err, memberId }, 'Daily email failed')
      if (logIds === null) return
      const providerResponse = err instanceof EmailSendError ? (err.providerResponse ?? null) : null
      const message = err instanceof Error ? err.message : 'Unknown error'
      await this.repo
        .markFailed(logIds, message, providerResponse, now)
        .catch((e) => logger.error({ err: e, memberId }, 'Could not record failure'))
    }
  }
}
