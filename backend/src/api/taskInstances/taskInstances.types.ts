import { taskInstances } from '@/database/schema'

export type TaskInstance = typeof taskInstances.$inferSelect

// originalAssignedTo is excluded: the repository fills a placeholder and the validate trigger overwrites it
export type TaskInstanceCreate = Pick<
  typeof taskInstances.$inferInsert,
  'taskId' | 'dueDate' | 'originalDueDate' | 'assignedTo' | 'notes'
>

// taskId and originalDueDate are immutable (the DB raises an error if they change)
export type TaskInstanceUpdate = Partial<
  Pick<typeof taskInstances.$inferInsert, 'dueDate' | 'assignedTo' | 'status' | 'notes' | 'completedBy' | 'completedAt'>
>

export interface TaskInstanceFilter {
  taskId?: bigint | undefined
  assignedTo?: bigint | undefined
  status?: TaskInstance['status'] | undefined
  dueFrom?: Date | undefined
  dueTo?: Date | undefined
}
