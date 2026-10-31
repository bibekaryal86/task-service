import { asc, eq } from 'drizzle-orm'

import type { TaskInstanceItem, TaskInstanceItemUpdate } from '@/api/taskInstances/taskInstanceItems.types'
import { db } from '@/database/drizzle'
import type { Repository } from '@/database/repository'
import { taskInstanceItems } from '@/database/schema'
import { NotImplementedError } from '@/errors'
import { withActor } from '@/lib/actor'
import type { PaginatedResult } from '@/types'

export class TaskInstanceItemsRepository implements Repository<
  TaskInstanceItem,
  TaskInstanceItemUpdate,
  TaskInstanceItemUpdate,
  bigint
> {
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

  create(_data: TaskInstanceItemUpdate, _actorId: number): Promise<TaskInstanceItem> {
    throw new NotImplementedError()
  }

  readAll(): Promise<TaskInstanceItem[]> {
    throw new NotImplementedError()
  }

  read(_pageNumber: number, _perPage: number): Promise<PaginatedResult<TaskInstanceItem>> {
    throw new NotImplementedError()
  }

  delete(_id: bigint, _actorId: number): Promise<boolean> {
    throw new NotImplementedError()
  }
}
