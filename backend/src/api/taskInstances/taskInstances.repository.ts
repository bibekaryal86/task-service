import { and, asc, eq, gt, gte, lte, notExists, notInArray, sql, type SQL } from 'drizzle-orm'

import type { TaskInstanceItem } from '@/api/taskInstances/taskInstanceItems.types'
import type {
  TaskInstance,
  TaskInstanceCreate,
  TaskInstanceFilter,
  TaskInstanceUpdate,
} from '@/api/taskInstances/taskInstances.types'
import { db } from '@/database/drizzle'
import type { Repository } from '@/database/repository'
import { notificationLogs, taskInstanceItems, taskInstances, taskItems } from '@/database/schema'
import { NotImplementedError } from '@/errors'
import { runAsActor, type Tx } from '@/lib/actor'
import type { PaginatedResult } from '@/types'

export class TaskInstancesRepository implements Repository<TaskInstance, TaskInstanceCreate, TaskInstanceUpdate> {
  constructor(private readonly database: typeof db = db) {}

  async create(_data: TaskInstanceCreate, _actorId: number): Promise<TaskInstance> {
    throw new NotImplementedError()
  }

  async createMany(
    taskId: bigint,
    dueDates: Date[],
    assignedTo: bigint,
    actorId: number,
    tx?: Tx,
  ): Promise<TaskInstance[]> {
    if (dueDates.length === 0) return []
    return runAsActor(actorId, tx, (t) =>
      t
        .insert(taskInstances)
        .values(
          dueDates.map((d) => ({
            taskId,
            dueDate: d,
            originalDueDate: d,
            assignedTo,
            originalAssignedTo: assignedTo, // placeholder, the validate trigger overwrites it
          })),
        )
        .onConflictDoNothing({ target: [taskInstances.taskId, taskInstances.originalDueDate] })
        .returning(),
    )
  }

  async createWithItems(
    taskId: bigint,
    data: TaskInstanceCreate,
    actorId: number,
    tx?: Tx,
  ): Promise<{ instance: TaskInstance; items: TaskInstanceItem[] }> {
    return runAsActor(actorId, tx, async (t) => {
      const [instance] = await t
        .insert(taskInstances)
        // The trigger fills both assignee columns from the task before constraints are checked.
        .values({
          ...data,
          taskId,
          assignedTo: data.assignedTo ?? sql`NULL`,
          originalDueDate: data.dueDate,
          originalAssignedTo: data.assignedTo ?? sql`NULL`,
        })
        .returning()
      if (!instance) throw new Error('Failed to create task instance...')

      const template = await t
        .select()
        .from(taskItems)
        .where(and(eq(taskItems.taskId, instance.taskId), eq(taskItems.isActive, true)))
        .orderBy(asc(taskItems.position), asc(taskItems.id))

      const items =
        template.length === 0
          ? []
          : await t
              .insert(taskInstanceItems)
              .values(
                template.map((t) => ({
                  taskId: instance.taskId,
                  taskInstanceId: instance.id,
                  taskItemId: t.id,
                  title: t.title,
                  position: t.position,
                })),
              )
              .returning()

      return { instance, items }
    })
  }

  readAll(): Promise<TaskInstance[]> {
    throw new NotImplementedError()
  }

  async read(
    pageNumber: number,
    perPage: number,
    filter: TaskInstanceFilter = {},
  ): Promise<PaginatedResult<TaskInstance>> {
    pageNumber = Math.max(1, pageNumber)
    perPage = Math.max(1, perPage)

    const conditions: SQL[] = []
    if (filter.taskId !== undefined) conditions.push(eq(taskInstances.taskId, filter.taskId))
    if (filter.assignedTo !== undefined) conditions.push(eq(taskInstances.assignedTo, filter.assignedTo))
    if (filter.status !== undefined) conditions.push(eq(taskInstances.status, filter.status))
    if (filter.dueFrom !== undefined) conditions.push(gte(taskInstances.dueDate, filter.dueFrom))
    if (filter.dueTo !== undefined) conditions.push(lte(taskInstances.dueDate, filter.dueTo))
    const where = conditions.length > 0 ? and(...conditions) : undefined

    const [totalItems, data] = await Promise.all([
      this.database.$count(taskInstances, where),
      this.database
        .select()
        .from(taskInstances)
        .where(where)
        .orderBy(asc(taskInstances.dueDate), asc(taskInstances.id))
        .limit(perPage)
        .offset((pageNumber - 1) * perPage),
    ])

    const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / perPage)

    return {
      content: data,
      pagination: { totalItems, totalPages, pageNumber, perPage },
    }
  }

  async readOne(id: bigint, tx?: Tx): Promise<TaskInstance | null> {
    const [instance] = await (tx ?? this.database).select().from(taskInstances).where(eq(taskInstances.id, id)).limit(1)
    return instance ?? null
  }

  async readByTask(taskId: bigint, tx?: Tx): Promise<TaskInstance[]> {
    return (tx ?? this.database)
      .select()
      .from(taskInstances)
      .where(eq(taskInstances.taskId, taskId))
      .orderBy(asc(taskInstances.dueDate), asc(taskInstances.id))
  }

  async readOriginalDueDates(taskId: bigint, from: Date, to: Date, tx?: Tx): Promise<Date[]> {
    const rows = await (tx ?? this.database)
      .select({ d: taskInstances.originalDueDate })
      .from(taskInstances)
      .where(
        and(
          eq(taskInstances.taskId, taskId),
          gte(taskInstances.originalDueDate, from),
          lte(taskInstances.originalDueDate, to),
        ),
      )
    return rows.map((r) => r.d)
  }

  async update(id: bigint, changes: TaskInstanceUpdate, actorId: number, tx?: Tx): Promise<TaskInstance | null> {
    return runAsActor(actorId, tx, async (t) => {
      const [updated] = await t
        .update(taskInstances)
        .set({ ...changes })
        .where(eq(taskInstances.id, id))
        .returning()
      return updated ?? null
    })
  }

  async delete(id: bigint, actorId: number, tx?: Tx): Promise<boolean> {
    return runAsActor(actorId, tx, async (t) => {
      const [deleted] = await t
        .delete(taskInstances)
        .where(eq(taskInstances.id, id))
        .returning({ id: taskInstances.id })
      return deleted !== undefined
    })
  }

  /**
   * Deletes future, untouched, pending instances whose original due date is not in `keep`.
   * Untouched = not rescheduled, no ticked checklist item, no notification log.
   */
  async deleteStaleFuture(
    taskId: bigint,
    keep: Date[],
    from: Date,
    to: Date,
    actorId: number,
    tx: Tx,
  ): Promise<number> {
    const conditions = [
      eq(taskInstances.taskId, taskId),
      eq(taskInstances.status, 'pending'),
      gt(taskInstances.dueDate, from),
      lte(taskInstances.dueDate, to),
      eq(taskInstances.dueDate, taskInstances.originalDueDate),
      notExists(
        tx
          .select({ one: sql`1` })
          .from(taskInstanceItems)
          .where(and(eq(taskInstanceItems.taskInstanceId, taskInstances.id), eq(taskInstanceItems.isCompleted, true))),
      ),
      notExists(
        tx
          .select({ one: sql`1` })
          .from(notificationLogs)
          .where(eq(notificationLogs.taskInstanceId, taskInstances.id)),
      ),
    ]
    if (keep.length > 0) conditions.push(notInArray(taskInstances.originalDueDate, keep))

    return runAsActor(actorId, tx, async (t) => {
      const rows = await t
        .delete(taskInstances)
        .where(and(...conditions))
        .returning({ id: taskInstances.id })
      return rows.length
    })
  }

  /** Moves future pending instances that were still on the old assignee. Individually reassigned ones are kept. */
  async reassignFuturePending(
    taskId: bigint,
    from: bigint,
    to: bigint,
    now: Date,
    actorId: number,
    tx: Tx,
  ): Promise<number> {
    return runAsActor(actorId, tx, async (t) => {
      const rows = await t
        .update(taskInstances)
        .set({ assignedTo: to })
        .where(
          and(
            eq(taskInstances.taskId, taskId),
            eq(taskInstances.status, 'pending'),
            gt(taskInstances.dueDate, now),
            eq(taskInstances.assignedTo, from),
          ),
        )
        .returning({ id: taskInstances.id })
      return rows.length
    })
  }

  async lockOne(id: bigint, tx: Tx): Promise<TaskInstance | null> {
    const [i] = await tx.select().from(taskInstances).where(eq(taskInstances.id, id)).limit(1).for('update')
    return i ?? null
  }
}
