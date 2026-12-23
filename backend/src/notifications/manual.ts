import type { MembersRepository } from '@/api/members/members.repository'
import type { TaskInstancesRepository } from '@/api/taskInstances/taskInstances.repository'
import type { TasksRepository } from '@/api/tasks/tasks.repository'
import { AppError, BadRequestError, ConflictError } from '@/errors'
import { logger } from '@/lib/logger'
import type { NotificationDispatchRepository } from '@/notifications/dispatch.repository'
import { EmailSendError, type EmailSender } from '@/notifications/emailSender'
import { buildReminder } from '@/notifications/reminder'

const THROTTLE_MS = 10 * 60_000

export class ManualNotificationService {
  constructor(
    private readonly instancesRepo: TaskInstancesRepository,
    private readonly tasksRepo: TasksRepository,
    private readonly membersRepo: MembersRepository,
    private readonly dispatchRepo: NotificationDispatchRepository,
    private readonly sender: EmailSender,
  ) {}

  /** null = instance not found. Returns the log id once the email has been sent. */
  async notify(instanceId: bigint, recipientId: bigint | undefined, now = new Date()): Promise<bigint | null> {
    const instance = await this.instancesRepo.readOne(instanceId)
    if (!instance) return null
    if (instance.status !== 'pending') throw new ConflictError('Only pending instances can be reminded')

    const [task, recipient] = await Promise.all([
      this.tasksRepo.readOne(instance.taskId),
      this.membersRepo.readOne(recipientId ?? instance.assignedTo),
    ])
    if (!task) return null
    if (!recipient) throw new BadRequestError('Recipient not found')

    if (await this.dispatchRepo.hasRecentManual(instanceId, recipient.id, new Date(now.getTime() - THROTTLE_MS))) {
      throw new AppError(429, 'TOO_MANY_REQUESTS', 'A reminder was already sent recently')
    }

    const message = buildReminder({
      taskTitle: task.title,
      dueDate: instance.dueDate,
      recipientEmail: recipient.notificationEmail ?? recipient.email,
      recipientTimezone: recipient.timezone,
    })
    const logId = await this.dispatchRepo.createManual(task.id, instanceId, recipient.id, message.subject, now)

    try {
      const { providerResponse } = await this.sender.send(message)
      await this.dispatchRepo.markSent(logId, providerResponse, new Date())
      return logId
    } catch (err) {
      logger.warn({ err, instanceId: instanceId.toString() }, 'Manual notification failed')
      await this.dispatchRepo.markFailed(
        logId,
        err instanceof Error ? err.message : 'Unknown error',
        err instanceof EmailSendError ? (err.providerResponse ?? null) : null,
        new Date(),
      )
      throw new AppError(502, 'NOTIFICATION_FAILED', 'Could not send the notification')
    }
  }
}
