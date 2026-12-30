import { DateTime } from 'luxon'

import type { Member } from '@/api/members/members.types'
import type { EmailMessage } from '@/notifications/emailSender'
import { esc, oneLine } from '@/notifications/text'

export const DIGEST_SUBJECT = 'Task(s) Due Today'

export interface DigestTask {
  taskId: bigint
  taskInstanceId: bigint
  title: string
  dueDate: Date
}

export function buildDigest(recipient: Member, tasks: DigestTask[], today: DateTime): EmailMessage {
  const intro = `${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'} due today, ${today.toLocaleString(DateTime.DATE_HUGE)}:`
  const lines = tasks.map((t) => ({
    title: oneLine(t.title),
    time: DateTime.fromJSDate(t.dueDate, { zone: recipient.timezone }).toLocaleString(DateTime.TIME_SIMPLE),
  }))

  return {
    subject: DIGEST_SUBJECT,
    textBody: [intro, '', ...lines.map((l) => `- ${l.title} (${l.time})`)].join('\n'),
    htmlBody: `<p>${esc(intro)}</p><ul>${lines
      .map((l) => `<li><strong>${esc(l.title)}</strong> (${esc(l.time)})</li>`)
      .join('')}</ul>`,
    to: [recipient.notificationEmail ?? recipient.email],
  }
}
