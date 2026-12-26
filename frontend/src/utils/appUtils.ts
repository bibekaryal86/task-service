import {
  type MemberDto,
  PAGE_DEFAULT_LIMIT,
  PAGE_MAX_LIMIT,
  PAGE_MIN_DEFAULT,
  type PaginationQuery,
  type TaskInstanceDto,
  type TaskInstanceQuery,
  type TaskInstancesQuery,
  TaskInstanceStatusSchema,
  type TaskQuery,
  type TasksQuery,
} from 'task-service-common'

import { LEAD_TIME_REGEX } from '@/constants'
import type { ActiveFilter, CalSummary, Cursor, ItemStatus, RecurrenceFilter } from '@/types'
import type { FormErrors, MemberDtoWithColor } from '@/types'

export const findMember = (members: MemberDtoWithColor[], id: string): MemberDto | null => {
  const m = members.find((x) => x.member.id === id)
  if (!m) return null
  return m.member
}
export const getNumber = (value: number | string | null | undefined): number =>
  value ? (isNaN(Number(value)) ? 0 : Number(value)) : 0

export const getDate = (value: string | null | undefined): Date => (value ? new Date(value) : new Date())

export const checkNumber = (value: number | string | null | undefined): boolean => getNumber(value) > 0

export const capitalizeFirstLetter = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s)

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)

export const dayBounds = (dayKey: number) => {
  const today = new Date(dayKey)
  const weekStart = addDays(today, -((today.getDay() + 6) % 7)) // Monday
  return {
    today,
    tomorrow: addDays(today, 1),
    nextEnd: addDays(today, 8),
    weekStart,
    weekEnd: addDays(weekStart, 7),
  }
}

export const todayKey = (): number => {
  const n = new Date()
  return new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime()
}

export const currentMonth = (): Cursor => {
  const n = new Date()
  return { year: n.getFullYear(), month: n.getMonth() }
}

export const shiftMonth = (c: Cursor, delta: number): Cursor => {
  const d = new Date(c.year, c.month + delta, 1)
  return { year: d.getFullYear(), month: d.getMonth() }
}

export const monthTitle = (c: Cursor): string =>
  new Date(c.year, c.month, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })

export const monthParams = (year: number, month: number): TaskInstancesQuery => ({
  dueFrom: new Date(year, month, 1).toISOString(),
  dueTo: new Date(year, month + 1, 1).toISOString(),
  limit: PAGE_MAX_LIMIT,
  page: PAGE_MIN_DEFAULT,
})

export const startOfDayMs = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

const pad = (n: number) => String(n).padStart(2, '0')

export const toLocalInput = (d: Date): string =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`

export const isoToLocalInput = (iso?: string | null): string => (iso ? toLocalInput(new Date(iso)) : '')
export const localInputToIso = (v: string): string | undefined => (v ? new Date(v).toISOString() : undefined)
export const sendTimeToInput = (s: string): string => s.slice(0, 5)
export const inputToSendTime = (s: string): string => (s.length === 5 ? `${s}:00` : s)

type Reminder = { leadTime: string; sendTime: string }

/** Only reminders a day or more ahead go out at their send time. The others go out exactly that long before the due time. */
export const usesSendTime = (leadTime: string): boolean => /days?/i.test(leadTime)

/** Whether two reminders would go out at the same moment. */
export const isSameReminder = (a: Reminder, b: Reminder): boolean =>
  a.leadTime === b.leadTime && (!usesSendTime(a.leadTime) || a.sendTime === b.sendTime)

export const reminderLabel = ({ leadTime, sendTime }: Reminder): string =>
  usesSendTime(leadTime) ? `${leadTimeLabel(leadTime)} · ${sendTimeToInput(sendTime)}` : leadTimeLabel(leadTime)

const plural = (n: number, unit: string): string => `${n} ${unit}${n === 1 ? '' : 's'}`

export const leadTimeLabel = (lt: string): string => {
  const m = LEAD_TIME_REGEX.exec(lt.trim())
  if (!m || (m[1] === undefined && m[2] === undefined)) return lt

  const total = Number(m[1] ?? 0) * 86400 + Number(m[2] ?? 0) * 3600 + Number(m[3] ?? 0) * 60 + Number(m[4] ?? 0)
  if (total === 0) return 'At due time'

  const parts: string[] = []
  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  if (days) parts.push(plural(days, 'day'))
  if (hours) parts.push(plural(hours, 'hour'))
  if (minutes) parts.push(plural(minutes, 'minute'))
  if (seconds) parts.push(plural(seconds, 'second'))

  return `${parts.join(' ')} before`
}

export const buildPaginationParams = (
  page: number = PAGE_MIN_DEFAULT,
  limit: number = PAGE_DEFAULT_LIMIT,
): PaginationQuery => ({
  page: page,
  limit: limit,
})

export const buildTaskListParams = (
  page: number = PAGE_MIN_DEFAULT,
  limit: number = PAGE_DEFAULT_LIMIT,
  assignedTo: string | null = null,
  active: ActiveFilter | null = null,
  recurrence: RecurrenceFilter | null = null,
  title: string | null = null,
  taskArea: string[] | null = null,
): TasksQuery => ({
  assignedTo: assignedTo ?? undefined,
  active: active ?? undefined,
  recurrence: recurrence ?? undefined,
  title: title ?? undefined,
  taskArea: taskArea ?? undefined,
  page,
  limit,
})

export const buildTaskDetailParams = (
  historyPage: number = PAGE_MIN_DEFAULT,
  historyLimit: number = PAGE_DEFAULT_LIMIT,
): TaskQuery => ({
  includeItems: true,
  includeInstances: true,
  includeConfigs: true,
  includeHistory: true,
  historyPage,
  historyLimit,
})

export const buildHomeTaskInstanceParams = (dayKey: number): { open: TaskInstancesQuery; done: TaskInstancesQuery } => {
  const { nextEnd, weekStart, weekEnd } = dayBounds(dayKey)
  const paging = { page: PAGE_MIN_DEFAULT, limit: PAGE_MAX_LIMIT }
  return {
    open: { ...paging, status: TaskInstanceStatusSchema.enum.pending, dueTo: nextEnd.toISOString() },
    done: {
      ...paging,
      status: TaskInstanceStatusSchema.enum.completed,
      dueFrom: weekStart.toISOString(),
      dueTo: weekEnd.toISOString(),
    },
  }
}

export const buildTaskInstanceDetailParams = (
  historyPage: number = PAGE_MIN_DEFAULT,
  historyLimit: number = PAGE_DEFAULT_LIMIT,
): TaskInstanceQuery => ({
  includeItems: true,
  includeHistory: true,
  includePrevInstances: true,
  historyPage,
  historyLimit,
})

const friendly = (key: string, message: string): string => {
  if (key === 'title') return 'Title is required'
  if (/^items\.\d+\.title$/.test(key)) return 'Item title is required'
  if (key === 'startDate') return 'Start date is required'
  if (key === 'assignedTo') return 'Select an assignee'
  if (key === 'recurrence') return 'Valid recurrence is required'
  return message
}

export const issuesToErrors = (issues: { path: PropertyKey[]; message: string }[]): FormErrors => {
  const errors: FormErrors = {}
  for (const issue of issues) {
    let key = issue.path.map(String).join('.')
    if (!key && issue.message.startsWith('endDate')) key = 'endDate'
    if (!key && issue.message.startsWith('Duplicate notification')) key = 'notificationConfigs'
    if (!key) key = '_form'
    errors[key] ??= friendly(key, issue.message)
  }
  return errors
}

export const parseDays = (s: string): number => (s.trim() === '' ? Number.NaN : Number(s))

export const describeRecurrence = (input: string | number): string => {
  const days = typeof input === 'string' ? parseDays(input) : input
  if (!Number.isFinite(days)) return ''
  if (days === 0) return 'Once'
  if (days === 1) return 'Daily'
  if (days === 7) return 'Weekly'
  return `Every ${days} days`
}

/** As on the home page, a task due earlier today is not overdue until the day is over. */
export const statusOf = (instance: TaskInstanceDto, nowMs: number): ItemStatus => {
  if (instance.status === 'completed') return 'done'
  if (instance.status === 'skipped') return 'skipped'
  return +new Date(instance.dueDate) < startOfDayMs(new Date(nowMs)) ? 'overdue' : 'pending'
}

export const calendarSummarize = (instances: TaskInstanceDto[], nowMs: number): CalSummary => {
  const s: CalSummary = { done: 0, overdue: 0, pending: 0, skipped: 0, total: instances.length }
  for (const instance of instances) s[statusOf(instance, nowMs)] += 1
  return s
}
