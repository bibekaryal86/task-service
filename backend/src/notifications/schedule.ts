import { DateTime } from 'luxon'
import type { LeadTime } from 'task-service-common'

const LEAD: Record<LeadTime, { days: number; minutes: number }> = {
  '00:00:00': { days: 0, minutes: 0 },
  '00:01:00': { days: 0, minutes: 1 },
  '00:05:00': { days: 0, minutes: 5 },
  '00:10:00': { days: 0, minutes: 10 },
  '00:15:00': { days: 0, minutes: 15 },
  '00:30:00': { days: 0, minutes: 30 },
  '00:45:00': { days: 0, minutes: 45 },
  '01:00:00': { days: 0, minutes: 60 },
  '02:00:00': { days: 0, minutes: 120 },
  '03:00:00': { days: 0, minutes: 180 },
  '06:00:00': { days: 0, minutes: 360 },
  '12:00:00': { days: 0, minutes: 720 },
  '1 day': { days: 1, minutes: 0 },
  '2 days': { days: 2, minutes: 0 },
  '3 days': { days: 3, minutes: 0 },
  '5 days': { days: 5, minutes: 0 },
  '7 days': { days: 7, minutes: 0 },
  '14 days': { days: 14, minutes: 0 },
  '30 days': { days: 30, minutes: 0 },
}

/**
 * When a reminder should go out. Lead times under a day fire at exactly due - lead (send_time is ignored).
 * Day-based lead times fire at send_time, in the recipient's timezone, on the day that many days before.
 * Returns null for a lead time outside the enum (a hand-inserted row) or an invalid timezone.
 */
export function notificationFireTime(dueDate: Date, leadTime: string, sendTime: string, timeZone: string): Date | null {
  const lead = LEAD[leadTime as LeadTime]
  const due = DateTime.fromJSDate(dueDate, { zone: timeZone })
  if (!lead || !due.isValid) return null

  if (lead.days === 0) return due.minus({ minutes: lead.minutes }).toJSDate()

  const [hour = 0, minute = 0, second = 0] = sendTime.split(':').map(Number)
  return due.minus({ days: lead.days }).set({ hour, minute, second, millisecond: 0 }).toJSDate()
}
