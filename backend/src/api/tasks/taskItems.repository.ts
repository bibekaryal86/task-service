import { and, asc, eq } from 'drizzle-orm'

import type { TaskItem, TaskItemCreate, TaskItemUpdate } from '@/api/tasks/taskItems.types'
import { db } from '@/database/drizzle'
import type { Repository } from '@/database/repository'
import { taskItems } from '@/database/schema'
import { withActor } from '@/lib/actor'
import type { PaginatedResult } from '@/types'

export class TaskItemsRepository implements Repository<TaskItem, TaskItemCreate, TaskItemUpdate, bigint> {
  constructor(private readonly database: typeof db = db) {}

  async create(item: TaskItemCreate, actorId: number): Promise<TaskItem> {
    return withActor(actorId, async (tx) => {
      const [created] = await tx.insert(taskItems).values(item).returning()
      if (!created) throw new Error('Failed to create task item')
      return created
    })
  }

  // TODO cleanup
  // async readAll(): Promise<TaskItem[]> {
  //   return this.database.select().from(taskItems).orderBy(asc(taskItems.taskId), asc(taskItems.position))
  // }
  //
  // async read(pageNumber: number, perPage: number): Promise<PaginatedResult<TaskItem>> {
  //   pageNumber = Math.max(1, pageNumber)
  //   perPage = Math.max(1, perPage)
  //
  //   const [totalItems, data] = await Promise.all([
  //     this.database.$count(taskItems),
  //     this.database
  //       .select()
  //       .from(taskItems)
  //       .orderBy(asc(taskItems.taskId), asc(taskItems.position), asc(taskItems.id))
  //       .limit(perPage)
  //       .offset((pageNumber - 1) * perPage),
  //   ])
  //
  //   const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / perPage)
  //
  //   return {
  //     content: data,
  //     pagination: { totalItems, totalPages, pageNumber, perPage },
  //   }
  // }
  //
  async readOne(id: bigint): Promise<TaskItem | null> {
    const [item] = await this.database.select().from(taskItems).where(eq(taskItems.id, id)).limit(1)
    return item ?? null
  }

  async readByTask(taskId: bigint, activeOnly = false): Promise<TaskItem[]> {
    return this.database
      .select()
      .from(taskItems)
      .where(
        activeOnly ? and(eq(taskItems.taskId, taskId), eq(taskItems.isActive, true)) : eq(taskItems.taskId, taskId),
      )
      .orderBy(asc(taskItems.position), asc(taskItems.id))
  }

  async update(id: bigint, changes: TaskItemUpdate, actorId: number): Promise<TaskItem | null> {
    return withActor(actorId, async (tx) => {
      const [updated] = await tx
        .update(taskItems)
        .set({ ...changes })
        .where(eq(taskItems.id, id))
        .returning()
      return updated ?? null
    })
  }

  async delete(id: bigint, actorId: number): Promise<boolean> {
    return withActor(actorId, async (tx) => {
      const [deleted] = await tx.delete(taskItems).where(eq(taskItems.id, id)).returning({ id: taskItems.id })
      return deleted !== undefined
    })
  }

  read(_pageNumber: number, _perPage: number): Promise<PaginatedResult<TaskItem>> {
    throw new Error('Not implemented')
  }

  readAll(): Promise<TaskItem[]> {
    throw new Error('Not implemented')
  }
}
