import {
  PAGE_DEFAULT_LIMIT,
  PAGE_MIN_DEFAULT,
  type TaskInstanceQuery,
  type TaskInstancesQuery,
} from 'task-service-common'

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

export const buildTaskInstanceListParams = (
  dayKey: number,
  page: number = PAGE_MIN_DEFAULT,
  limit: number = PAGE_DEFAULT_LIMIT,
): TaskInstancesQuery => ({
  dueTo: dayBounds(dayKey).nextEnd.toISOString(),
  page: page,
  limit: limit,
})

export const buildTaskInstanceDetailParams = (
  historyPage: number = PAGE_MIN_DEFAULT,
  historyLimit: number = PAGE_DEFAULT_LIMIT,
): TaskInstanceQuery => ({
  includeItems: true,
  includeHistory: true,
  historyPage: historyPage,
  historyLimit: historyLimit,
})
