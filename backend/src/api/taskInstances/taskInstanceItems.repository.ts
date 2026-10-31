import { asc, eq } from 'drizzle-orm'

import type { TaskInstanceItem, TaskInstanceItemUpdate } from '@/api/taskInstances/taskInstanceItems.types'
import { db } from '@/database/drizzle'
import { taskInstanceItems } from '@/database/schema'
import { withActor } from '@/lib/actor'

export class TaskInstanceItemsRepository {
  constructor(private readonly database: typeof db = db) {}

  async readOne(id: bigint): Promise<TaskInstanceItem | null> {
    const [item] = await this.database.select().from(taskInstanceItems).where(eq(taskInstanceItems.id, id)).limit(1)
    return item ?? null
  }

  async readByInstance(taskInstanceId: bigint): Promise<TaskInstanceItem[]> {
    return this.database
      .select()
      .from(taskInstanceItems)
      .where(eq(taskInstanceItems.taskInstanceId, taskInstanceId))
      .orderBy(asc(taskInstanceItems.position), asc(taskInstanceItems.id))
  }

  async update(id: bigint, changes: TaskInstanceItemUpdate, actorId: number): Promise<TaskInstanceItem | null> {
    return withActor(actorId, async (tx) => {
      const [updated] = await tx
        .update(taskInstanceItems)
        .set({ ...changes })
        .where(eq(taskInstanceItems.id, id))
        .returning()
      return updated ?? null
    })
  }
}
