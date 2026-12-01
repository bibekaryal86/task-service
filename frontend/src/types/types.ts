import type {
  LeadTime,
  MemberDto,
  RecurrenceFrequency,
  TaskEffort,
  TaskInstanceDto,
  TaskPriority,
} from 'task-service-common'

export type FormErrors = Record<string, string>

export type GroupKey = 'over' | 'today' | 'next' | 'done'
export type Groups = Record<GroupKey, TaskInstanceDto[]>
export type RowMenuTarget = { taskInstance: TaskInstanceDto; anchor: HTMLElement }
export type Toast = { message: string; undo?: () => void }

export type MemberDtoWithColor = { member: MemberDto; color: string }
export type MembersContextValue = {
  me: string
  members: MemberDtoWithColor[]
  get: (id: string) => MemberDtoWithColor
}

export type DraftTaskItem = { title: string; description: string }
export type DraftNotificationConfig = { leadTime: LeadTime; sendTime: string }

export type TaskFormValues = {
  title: string
  description: string
  recurrence: RecurrenceFrequency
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
