import { and, asc, eq, gt, inArray } from 'drizzle-orm'

import type { TaskInstanceItem, TaskInstanceItemUpdate } from '@/api/taskInstances/taskInstanceItems.types'
import type { TaskItem } from '@/api/tasks/taskItems.types'
import { db } from '@/database/drizzle'
import type { Repository } from '@/database/repository'
import { taskInstanceItems, taskInstances, taskItems } from '@/database/schema'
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

  async readOne(id: bigint, tx?: Tx): Promise<TaskInstanceItem | null> {
    const [item] = await (tx ?? this.database)
      .select()
      .from(taskInstanceItems)
      .where(eq(taskInstanceItems.id, id))
      .limit(1)
    return item ?? null
  }

  async readByInstances(taskInstanceIds: bigint[]): Promise<TaskInstanceItem[]> {
    return this.database
      .select()
      .from(taskInstanceItems)
      .where(inArray(taskInstanceItems.taskInstanceId, taskInstanceIds))
      .orderBy(asc(taskInstanceItems.taskInstanceId), asc(taskInstanceItems.position), asc(taskInstanceItems.id))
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

  private futurePendingInstanceIds(t: Tx, taskId: bigint | null, now: Date) {
    return t
      .select({ id: taskInstances.id })
      .from(taskInstances)
      .where(
        and(
          eq(taskInstances.status, 'pending'),
          gt(taskInstances.dueDate, now),
          ...(taskId !== null ? [eq(taskInstances.taskId, taskId)] : []),
        ),
      )
  }

  async addItemToFuture(item: TaskItem, now: Date, actorId: number, tx?: Tx): Promise<number> {
    return runAsActor(actorId, tx, async (t) => {
      const ids = await this.futurePendingInstanceIds(t, item.taskId, now)
      if (ids.length === 0) return 0
      const rows = await t
        .insert(taskInstanceItems)
        .values(
          ids.map((i) => ({
            taskId: item.taskId,
            taskInstanceId: i.id,
            taskItemId: item.id,
            title: item.title,
            position: item.position,
          })),
        )
        .onConflictDoNothing({ target: [taskInstanceItems.taskInstanceId, taskInstanceItems.taskItemId] })
        .returning({ id: taskInstanceItems.id })
      return rows.length
    })
  }

  /** Removes the item from future pending instances, except where it was already ticked. */
  async removeItemFromFuture(taskItemId: bigint, now: Date, actorId: number, tx?: Tx): Promise<number> {
    return runAsActor(actorId, tx, async (t) => {
      const rows = await t
        .delete(taskInstanceItems)
        .where(
          and(
            eq(taskInstanceItems.taskItemId, taskItemId),
            eq(taskInstanceItems.isCompleted, false),
            inArray(taskInstanceItems.taskInstanceId, this.futurePendingInstanceIds(t, null, now)),
          ),
        )
        .returning({ id: taskInstanceItems.id })
      return rows.length
    })
  }

  /** Title or position changed on the template: update the snapshot on future, unticked copies. */
  async syncItemToFuture(
    taskItemId: bigint,
    changes: { title?: string; position?: number },
    now: Date,
    actorId: number,
    tx?: Tx,
  ): Promise<number> {
    if (changes.title === undefined && changes.position === undefined) return 0
    return runAsActor(actorId, tx, async (t) => {
      const rows = await t
        .update(taskInstanceItems)
        .set({ ...changes })
        .where(
          and(
            eq(taskInstanceItems.taskItemId, taskItemId),
            eq(taskInstanceItems.isCompleted, false),
            inArray(taskInstanceItems.taskInstanceId, this.futurePendingInstanceIds(t, null, now)),
          ),
        )
        .returning({ id: taskInstanceItems.id })
      return rows.length
    })
  }

  async countIncomplete(instanceId: bigint, tx: Tx): Promise<number> {
    return tx.$count(
      taskInstanceItems,
      and(eq(taskInstanceItems.taskInstanceId, instanceId), eq(taskInstanceItems.isCompleted, false)),
    )
  }

  async completeAll(instanceId: bigint, completedBy: bigint, now: Date, actorId: number, tx: Tx): Promise<number> {
    return runAsActor(actorId, tx, async (t) => {
      const rows = await t
        .update(taskInstanceItems)
        .set({ isCompleted: true, completedBy, completedAt: now })
        .where(and(eq(taskInstanceItems.taskInstanceId, instanceId), eq(taskInstanceItems.isCompleted, false)))
        .returning({ id: taskInstanceItems.id })
      return rows.length
    })
  }
}
