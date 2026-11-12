import { and, asc, eq } from 'drizzle-orm'

import type { TaskItem, TaskItemCreate, TaskItemUpdate } from '@/api/tasks/taskItems.types'
import { db } from '@/database/drizzle'
import type { Repository } from '@/database/repository'
import { taskItems } from '@/database/schema'
import { NotImplementedError } from '@/errors'
import { runAsActor, type Tx } from '@/lib/actor'
import type { PaginatedResult } from '@/types'

export class TaskItemsRepository implements Repository<TaskItem, TaskItemCreate, TaskItemUpdate> {
  constructor(private readonly database: typeof db = db) {}

  async create(item: TaskItemCreate, actorId: number, tx?: Tx): Promise<TaskItem> {
    return runAsActor(actorId, tx, async (t) => {
      const [created] = await t.insert(taskItems).values(item).returning()
      if (!created) throw new Error('Failed to create task item')
      return created
    })
  }

  async createMany(
    taskId: bigint,
    items: { title: string; description: string }[],
    actorId: number,
    tx?: Tx,
  ): Promise<TaskItem[]> {
    if (items.length === 0) return []
    return runAsActor(actorId, tx, (t) =>
      t
        .insert(taskItems)
        .values(items.map((it, i) => ({ taskId, ...it, position: i + 1 })))
        .returning(),
    )
  }

  readAll(): Promise<TaskItem[]> {
    throw new NotImplementedError()
  }

  read(_pageNumber: number, _perPage: number): Promise<PaginatedResult<TaskItem>> {
    throw new NotImplementedError()
  }

  async readOne(id: bigint, tx?: Tx): Promise<TaskItem | null> {
    const [item] = await (tx ?? this.database).select().from(taskItems).where(eq(taskItems.id, id)).limit(1)
    return item ?? null
  }

  async readByTask(taskId: bigint, activeOnly = false, tx?: Tx): Promise<TaskItem[]> {
    return (tx ?? this.database)
      .select()
      .from(taskItems)
      .where(
        activeOnly ? and(eq(taskItems.taskId, taskId), eq(taskItems.isActive, true)) : eq(taskItems.taskId, taskId),
      )
      .orderBy(asc(taskItems.position), asc(taskItems.id))
  }

  async update(id: bigint, changes: TaskItemUpdate, actorId: number, tx?: Tx): Promise<TaskItem | null> {
    return runAsActor(actorId, tx, async (t) => {
      const [updated] = await t
        .update(taskItems)
        .set({ ...changes })
        .where(eq(taskItems.id, id))
        .returning()
      return updated ?? null
    })
  }

  async delete(id: bigint, actorId: number, tx?: Tx): Promise<boolean> {
    return runAsActor(actorId, tx, async (t) => {
      const [deleted] = await t.delete(taskItems).where(eq(taskItems.id, id)).returning({ id: taskItems.id })
      return deleted !== undefined
    })
  }
}
