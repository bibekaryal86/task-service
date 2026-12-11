import type { NotificationConfig } from '@/api/notificationConfigs/notificationConfigs.types'
import type { TaskInstance } from '@/api/taskInstances/taskInstances.types'
import type { TaskItem } from '@/api/tasks/taskItems.types'
import { tasks } from '@/database/schema'

export type Task = typeof tasks.$inferSelect
export type TaskCreate = Pick<
  typeof tasks.$inferInsert,
  | 'title'
  | 'description'
  | 'recurrence'
  | 'priority'
  | 'effort'
  | 'taskArea'
  | 'assignedTo'
  | 'startDate'
  | 'endDate'
  | 'isActive'
>
export type TaskUpdate = Partial<TaskCreate>

export type TaskCreateInput = Omit<TaskCreate, 'assignedTo'> & {
  assignedTo?: bigint | undefined
  items: { title: string; description: string }[]
  notificationConfigs: { leadTime: string; sendTime: string }[]
}

export interface CreatedTask {
  task: Task
  items: TaskItem[]
  notificationConfigs: NotificationConfig[]
  instances: TaskInstance[]
  instanceItemsCount: number
}

export interface TaskFilter {
  assignedTo?: bigint | undefined
  isActive?: boolean | undefined
  recurrence?: number | undefined
  title?: string | undefined
  taskArea?: string[] | undefined
}
