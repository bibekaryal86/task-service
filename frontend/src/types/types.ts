import type {
  LeadTime,
  MemberDto,
  TaskEffort,
  TaskInstanceDto,
  TaskInstanceItemDtoClean,
  TaskPriority,
} from 'task-service-common'

import type { TaskInstanceActions } from '@/actions'

export type FormErrors = Record<string, string>

export type GroupKey = 'over' | 'today' | 'next' | 'done'
export type Groups = Record<GroupKey, TaskInstanceDto[]>
export type RowMenuTarget = { taskInstance: TaskInstanceDto; anchor: HTMLElement }
export type Toast = { message: string; undo?: () => void }

export type MemberDtoWithColor = { member: MemberDto; color: string }
export type MembersContextValue = {
  error: Error | null
  isLoading: boolean
  me: string
  members: MemberDtoWithColor[]
  getMember: (id: string | number) => MemberDtoWithColor
}

export type DraftTaskItem = { title: string; description: string }
export type DraftNotificationConfig = { leadTime: LeadTime; sendTime: string }

export type TaskFormValues = {
  title: string
  description: string
  recurrence: number | string
  priority: TaskPriority
  effort: TaskEffort
  taskArea: string[]
  assignedTo: string
  startDate: string // datetime-local value
  endDate: string // datetime-local value, '' = none
  isActive: boolean
  // create-only: the API has no endpoints to change these afterwards
  items: DraftTaskItem[]
  notificationConfigs: DraftNotificationConfig[]
}

export type ItemStatus = 'done' | 'overdue' | 'pending' | 'skipped'
export type Cursor = { year: number; month: number }
export type GridCell = { date: Date; inMonth: boolean }
export type CalSummary = Record<ItemStatus, number> & { total: number }

export type ActiveFilter = 'all' | 'active' | 'inactive'
export type RecurrenceFilter = 'all' | 'once' | 'recurring'

export type TaskInstanceHandlers = Pick<
  TaskInstanceActions,
  'assign' | 'saveNotes' | 'skip' | 'reopen' | 'reschedule' | 'remind'
> & {
  onComplete: (taskInstance: TaskInstanceDto) => void
  onToggleItem: (taskInstance: TaskInstanceDto, taskInstanceItem: TaskInstanceItemDtoClean) => void
}
