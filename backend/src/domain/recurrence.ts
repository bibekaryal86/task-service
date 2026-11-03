import { DateTime, type DurationLikeObject } from 'luxon'

export type Recurrence =
  'once' | 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'semiannually' | 'annually'

const RULES: Record<Exclude<Recurrence, 'once'>, { unit: 'days' | 'weeks' | 'months' | 'years'; step: number }> = {
  daily: { unit: 'days', step: 1 },
  weekly: { unit: 'weeks', step: 1 },
  biweekly: { unit: 'weeks', step: 2 },
  monthly: { unit: 'months', step: 1 },
  quarterly: { unit: 'months', step: 3 },
  semiannually: { unit: 'months', step: 6 },
  annually: { unit: 'years', step: 1 },
}

export interface OccurrenceInput {
  startDate: Date
  endDate?: Date | null | undefined
  recurrence: Recurrence
  timeZone: string
  from: Date
  to: Date
  limit?: number | undefined
}

/**
 * Occurrence instants (UTC) of a task within [from, to].
 *
 * Wall-clock time is kept in the assignee's timezone, so "9:00 every Monday" stays 9:00 across DST.
 * Every occurrence is computed from the start date (anchor + k * step) and not from the previous
 * occurrence, so month-end clamping does not drift (Jan 31 -> Feb 28 -> Mar 31, not Mar 28).
 */
export function generateOccurrences(input: OccurrenceInput): Date[] {
  const { startDate, endDate = null, recurrence, timeZone, from, to, limit = 1000 } = input

  const anchor = DateTime.fromJSDate(startDate, { zone: timeZone })
  if (!anchor.isValid) throw new Error(`Invalid timezone: ${timeZone}`)

  const fromMs = from.getTime()
  const toMs = Math.min(to.getTime(), endDate?.getTime() ?? Infinity)
  if (toMs < fromMs) return []

  if (recurrence === 'once') {
    const ms = startDate.getTime()
    return ms >= fromMs && ms <= toMs ? [new Date(ms)] : []
  }

  const { unit, step } = RULES[recurrence]

  // Skip ahead instead of walking from the start date; back off by one step to be safe.
  const elapsed = DateTime.fromJSDate(from, { zone: timeZone }).diff(anchor, unit).as(unit)
  let k = Math.max(0, Math.floor(elapsed / step) - 1)

  const out: Date[] = []
  for (; ; k++) {
    const occurrence = anchor.plus({ [unit]: step * k } as DurationLikeObject)
    const ms = occurrence.toMillis()
    if (ms > toMs) break
    if (ms >= fromMs) {
      out.push(occurrence.toJSDate())
      if (out.length >= limit) break
    }
  }
  return out
}
