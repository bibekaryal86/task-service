import { taskItems } from '@/database/schema'

export type TaskItem = typeof taskItems.$inferSelect
export type TaskItemCreate = Pick<
  typeof taskItems.$inferInsert,
  'taskId' | 'title' | 'description' | 'position' | 'isActive'
>
// taskId is excluded on purpose: moving an item to another task would break task_instance_items' composite FK
export type TaskItemUpdate = Partial<Pick<TaskItemCreate, 'title' | 'description' | 'position' | 'isActive'>>
