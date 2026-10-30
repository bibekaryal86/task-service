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
