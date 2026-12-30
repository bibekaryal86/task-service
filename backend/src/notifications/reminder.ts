import { DateTime } from 'luxon'

import type { Candidate } from '@/notifications/dispatch.repository'
import type { EmailMessage } from '@/notifications/emailSender'
import { esc, oneLine } from '@/notifications/text'

export type ReminderInput = Pick<Candidate, 'taskTitle' | 'dueDate' | 'recipientEmail' | 'recipientTimezone'>

export function buildReminder(c: ReminderInput): EmailMessage {
  const due = DateTime.fromJSDate(c.dueDate, { zone: c.recipientTimezone }).toLocaleString(DateTime.DATETIME_FULL)
  const title = oneLine(c.taskTitle)

  return {
    subject: `Reminder: ${title}`,
    textBody: `Reminder: "${title}" is due ${due}.`,
    htmlBody: `<p>Reminder: <strong>${esc(title)}</strong> is due ${esc(due)}.</p>`,
    to: [c.recipientEmail],
  }
}
