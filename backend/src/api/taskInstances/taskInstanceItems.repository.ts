import { and, asc, eq } from 'drizzle-orm'

import type { TaskInstanceItem, TaskInstanceItemUpdate } from '@/api/taskInstances/taskInstanceItems.types'
import { db } from '@/database/drizzle'
import type { Repository } from '@/database/repository'
import { taskInstanceItems, taskItems } from '@/database/schema'
import { NotImplementedError } from '@/errors'
import { runAsActor, type Tx } from '@/lib/actor'
import type { PaginatedResult } from '@/types'

export class TaskInstanceItemsRepository implements Repository<
  TaskInstanceItem,
  TaskInstanceItemUpdate,
  TaskInstanceItemUpdate
> {
  constructor(private readonly database: typeof db = db) {}

  create(_data: TaskInstanceItemUpdate, _actorId: number): Promise<TaskInstanceItem> {
    throw new NotImplementedError()
  }

  async createForInstances(taskId: bigint, instanceIds: bigint[], actorId: number, tx?: Tx): Promise<number> {
    if (instanceIds.length === 0) return 0
    return runAsActor(actorId, tx, async (t) => {
      const template = await t
        .select()
        .from(taskItems)
        .where(and(eq(taskItems.taskId, taskId), eq(taskItems.isActive, true)))
        .orderBy(asc(taskItems.position), asc(taskItems.id))
      if (template.length === 0) return 0

      const rows = instanceIds.flatMap((taskInstanceId) =>
        template.map((it) => ({ taskId, taskInstanceId, taskItemId: it.id, title: it.title, position: it.position })),
      )
      for (let i = 0; i < rows.length; i += 2000) {
        await t.insert(taskInstanceItems).values(rows.slice(i, i + 2000)) // stays under the 65535 parameter limit
      }
      return rows.length
    })
  }

  readAll(): Promise<TaskInstanceItem[]> {
    throw new NotImplementedError()
  }

  read(_pageNumber: number, _perPage: number): Promise<PaginatedResult<TaskInstanceItem>> {
    throw new NotImplementedError()
  }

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

  async update(
    id: bigint,
    changes: TaskInstanceItemUpdate,
    actorId: number,
    tx?: Tx,
  ): Promise<TaskInstanceItem | null> {
    return runAsActor(actorId, tx, async (t) => {
      const [updated] = await t
        .update(taskInstanceItems)
        .set({ ...changes })
        .where(eq(taskInstanceItems.id, id))
        .returning()
      return updated ?? null
    })
  }

  async delete(id: bigint, actorId: number, tx?: Tx): Promise<boolean> {
    return runAsActor(actorId, tx, async (t) => {
      const [deleted] = await t
        .delete(taskInstanceItems)
        .where(eq(taskInstanceItems.id, id))
        .returning({ id: taskInstanceItems.id })
      return deleted !== undefined
    })
  }
}
