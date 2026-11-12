import { taskInstances } from '@/database/schema'

export type TaskInstance = typeof taskInstances.$inferSelect

// originalAssignedTo is excluded: the repository fills a placeholder and the validate trigger overwrites it
export type TaskInstanceCreate = Pick<typeof taskInstances.$inferInsert, 'dueDate' | 'notes'> &
  Partial<Pick<typeof taskInstances.$inferInsert, 'assignedTo'>>
// taskId and originalDueDate are immutable (the DB raises an error if they change)
export type TaskInstanceUpdate = Partial<
  Pick<typeof taskInstances.$inferInsert, 'dueDate' | 'assignedTo' | 'status' | 'notes' | 'completedBy' | 'completedAt'>
>

// Status changes go through complete/reopen/skip so the status, completedBy and completedAt always move together
export type TaskInstanceEditable = Pick<TaskInstanceUpdate, 'dueDate' | 'assignedTo' | 'notes'>

export interface TaskInstanceFilter {
  taskId?: bigint | undefined
  assignedTo?: bigint | undefined
  status?: TaskInstance['status'] | undefined
  dueFrom?: Date | undefined
  dueTo?: Date | undefined
}
