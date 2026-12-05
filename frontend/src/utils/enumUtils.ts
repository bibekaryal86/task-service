import {
  jobStatus,
  leadTimes,
  notificationStatuses,
  notificationTypes,
  recurrenceFrequencies,
  taskEfforts,
  taskInstanceStatuses,
  taskPriorities,
} from 'task-service-common'

export interface Option<K extends string = string> {
  readonly value: K
  readonly label: string
}

export function toOptions<T extends Record<string, string>>(labels: T): readonly Option<keyof T & string>[] {
  return (Object.keys(labels) as (keyof T & string)[]).map((value) => ({ value, label: labels[value] }))
}

export function pickOptions<T extends Record<string, string>, K extends keyof T & string>(
  labels: T,
  keys: readonly K[],
): readonly Option<K>[] {
  return keys.map((value) => ({ value, label: labels[value] }))
}

export function labelOf<T extends Record<string, string>>(labels: T, key: string | null | undefined): string {
  if (key == null) return '—'
  return Object.hasOwn(labels, key) ? labels[key as keyof T & string] : key
}

export const recurrenceOptions = toOptions(recurrenceFrequencies)
export const priorityOptions = toOptions(taskPriorities)
export const effortOptions = toOptions(taskEfforts)
export const leadTimeOptions = toOptions(leadTimes)
export const instanceStatusOptions = toOptions(taskInstanceStatuses)
export const notificationStatusOptions = toOptions(notificationStatuses)
export const notificationTypeOptions = toOptions(notificationTypes)
export const jobStatusOptions = toOptions(jobStatus)

// in a form: the value is the key, the user sees the label
// <EnumSelect options={recurrenceOptions} value={form.recurrence} onChange={(v) => setForm({ ...form, recurrence: v })} />
// in a table or badge
// <td>{labelOf(taskInstanceStatuses, row.status)}</td>
// a filter that offers only some statuses
// <EnumSelect options={pickOptions(taskInstanceStatuses, ['pending', 'completed'])} ... />
