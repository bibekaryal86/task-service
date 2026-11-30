import { LeadTimeSchema, RecurrenceFrequencySchema, TaskEffortSchema, TaskPrioritySchema } from 'task-service-common'
import type { TaskDtoClean, TaskQuery, PaginationQuery } from 'task-service-common'

export const RECURRENCE_OPTIONS = RecurrenceFrequencySchema.options
export const PRIORITY_OPTIONS = TaskPrioritySchema.options
export const EFFORT_OPTIONS = TaskEffortSchema.options
export const LEAD_TIME_OPTIONS = LeadTimeSchema.options

export type Recurrence = (typeof RECURRENCE_OPTIONS)[number]
export type Priority = (typeof PRIORITY_OPTIONS)[number]
export type Effort = (typeof EFFORT_OPTIONS)[number]
export type LeadTime = (typeof LEAD_TIME_OPTIONS)[number]

/* -------------------------------------------------------------------------- */
/*  Formatting helpers                                                         */
/* -------------------------------------------------------------------------- */

// ASSUMED lead-time format "hh:mm:ss"; anything else is shown as-is.

/* -------------------------------------------------------------------------- */
/*  Form values                                                                */
/* -------------------------------------------------------------------------- */

export type DraftItem = { title: string; description: string }
export type DraftNotificationConfig = { leadTime: LeadTime; sendTime: string }

export type TaskFormValues = {
  title: string
  description: string
  recurrence: Recurrence
  priority: Priority
  effort: Effort
  taskArea: string[]
  assignedTo: string
  startDate: string // datetime-local value
  endDate: string // datetime-local value, '' = none
  isActive: boolean
  // create-only: the API has no endpoints to change these afterwards
  items: DraftItem[]
  notificationConfigs: DraftNotificationConfig[]
}

/** Call from an event handler (it reads the clock), not during render. */
export const emptyForm = (assignedTo: string): TaskFormValues => ({
  title: '',
  description: '',
  recurrence: RECURRENCE_OPTIONS[0],
  priority: PRIORITY_OPTIONS.find((p) => String(p) === 'medium') ?? PRIORITY_OPTIONS[0],
  effort: EFFORT_OPTIONS[0],
  taskArea: [],
  assignedTo,
  startDate: toLocalInput(new Date()),
  endDate: '',
  isActive: true,
  items: [],
  notificationConfigs: [{ leadTime: DEFAULT_LEAD_TIME, sendTime: DEFAULT_SEND_TIME }],
})

export const taskToForm = (t: TaskDtoClean): TaskFormValues => ({
  title: t.title,
  description: t.description ?? '',
  recurrence: t.recurrence,
  priority: t.priority,
  effort: t.effort,
  taskArea: t.taskArea ?? [],
  assignedTo: t.assignedTo,
  startDate: isoToLocalInput(t.startDate),
  endDate: isoToLocalInput(t.endDate),
  isActive: t.isActive,
  items: [],
  notificationConfigs: [],
})

/* -------------------------------------------------------------------------- */
/*  Form values -> request input (validated with the shared zod schemas)       */
/* -------------------------------------------------------------------------- */

export const buildCreateInput = (v: TaskFormValues) => ({
  title: v.title.trim(),
  description: v.description.trim() || undefined,
  recurrence: v.recurrence,
  priority: v.priority,
  effort: v.effort,
  taskArea: v.taskArea.length ? v.taskArea : undefined,
  assignedTo: v.assignedTo,
  startDate: localInputToIso(v.startDate),
  endDate: localInputToIso(v.endDate) ?? null,
  isActive: v.isActive,
  items: v.items
    .filter((i) => i.title.trim())
    .map((i) => ({ title: i.title.trim(), description: i.description.trim() || undefined })),
  notificationConfigs: v.notificationConfigs,
})

/** Sends only what changed (the update schema is partial and strict). */
export const buildUpdateInput = (initial: TaskFormValues, v: TaskFormValues) => {
  const input: Record<string, unknown> = {}

  if (v.title.trim() !== initial.title) input.title = v.title.trim()
  if (v.description.trim() !== initial.description) input.description = v.description.trim()
  if (v.recurrence !== initial.recurrence) input.recurrence = v.recurrence
  if (v.priority !== initial.priority) input.priority = v.priority
  if (v.effort !== initial.effort) input.effort = v.effort
  if (JSON.stringify(v.taskArea) !== JSON.stringify(initial.taskArea)) input.taskArea = v.taskArea
  if (v.assignedTo !== initial.assignedTo) input.assignedTo = v.assignedTo
  if (v.startDate !== initial.startDate) input.startDate = localInputToIso(v.startDate)
  if (v.endDate !== initial.endDate) input.endDate = localInputToIso(v.endDate) ?? null
  if (v.isActive !== initial.isActive) input.isActive = v.isActive

  return { input, changed: Object.keys(input).length > 0 }
}

/* -------------------------------------------------------------------------- */
/*  zod issues -> per-field messages                                           */
/* -------------------------------------------------------------------------- */

export type FormErrors = Record<string, string>

const friendly = (key: string, message: string): string => {
  if (key === 'title') return 'Title is required'
  if (/^items\.\d+\.title$/.test(key)) return 'Item title is required'
  if (key === 'startDate') return 'Start date is required'
  if (key === 'assignedTo') return 'Select an assignee'
  return message
}

export const issuesToErrors = (issues: { path: PropertyKey[]; message: string }[]): FormErrors => {
  const errors: FormErrors = {}
  for (const issue of issues) {
    let key = issue.path.map(String).join('.')
    // cross-field refinements come back with an empty path
    if (!key && issue.message.startsWith('endDate')) key = 'endDate'
    if (!key && issue.message.startsWith('Duplicate notification')) key = 'notificationConfigs'
    if (!key) key = '_form'
    errors[key] ??= friendly(key, issue.message)
  }
  return errors
}
