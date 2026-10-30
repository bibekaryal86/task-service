import { taskInstanceItems } from '@/database/schema'

export type TaskInstanceItem = typeof taskInstanceItems.$inferSelect

// title, position and the ids are snapshots or structural, so only completion state and notes can change
export type TaskInstanceItemUpdate = Partial<
  Pick<typeof taskInstanceItems.$inferInsert, 'isCompleted' | 'notes' | 'completedBy' | 'completedAt'>
>
