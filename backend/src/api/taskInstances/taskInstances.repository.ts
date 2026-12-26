import { and, asc, desc, eq, gt, gte, isNotNull, isNull, lte, ne, sql, type SQL } from 'drizzle-orm'
import { PAGE_DEFAULT_LIMIT, type TaskInstanceStatus } from 'task-service-common'

import type { TaskInstanceItem } from '@/api/taskInstances/taskInstanceItems.types'
import type {
  TaskInstance,
  TaskInstanceCreate,
  TaskInstanceFilter,
  TaskInstanceUpdate,
} from '@/api/taskInstances/taskInstances.types'
import { db } from '@/database/drizzle'
import type { Repository } from '@/database/repository'
import { taskInstanceItems, taskInstances, taskItems } from '@/database/schema'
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

  // Latest due date first. The limit is per status, so that the many upcoming instances of a frequent task
  // do not crowd out the completed ones: it keeps the pending ones due soonest, and the latest of the others.
  async readByTask(taskId: bigint, statuses: TaskInstanceStatus[]): Promise<TaskInstance[]> {
    const rows = await Promise.all(
      statuses.map((status) => {
        const direction = status === 'pending' ? asc : desc
        return this.database
          .select()
          .from(taskInstances)
          .where(and(eq(taskInstances.taskId, taskId), eq(taskInstances.status, status)))
          .orderBy(direction(taskInstances.dueDate), direction(taskInstances.id))
          .limit(PAGE_DEFAULT_LIMIT)
      }),
    )
    return rows.flat().sort((a, b) => +b.dueDate - +a.dueDate || Number(b.id - a.id))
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

  async readLatestCompleted(taskId: bigint, tx: Tx): Promise<TaskInstance | null> {
    const [instance] = await tx
      .select()
      .from(taskInstances)
      .where(and(eq(taskInstances.taskId, taskId), isNotNull(taskInstances.completedAt)))
      .orderBy(desc(taskInstances.completedAt))
      .limit(1)

    return instance ?? null
  }

  async readLatestClosed(taskId: bigint, tx: Tx): Promise<TaskInstance | null> {
    const [instance] = await tx
      .select()
      .from(taskInstances)
      .where(and(eq(taskInstances.taskId, taskId), ne(taskInstances.status, 'pending')))
      .orderBy(desc(taskInstances.originalDueDate))
      .limit(1)

    return instance ?? null
  }

  async hasPendingAfter(taskId: bigint, originalDueDate: Date, tx: Tx): Promise<boolean> {
    const rows = await tx
      .select({ id: taskInstances.id })
      .from(taskInstances)
      .where(
        and(
          eq(taskInstances.taskId, taskId),
          eq(taskInstances.status, 'pending'),
          gt(taskInstances.originalDueDate, originalDueDate),
        ),
      )
      .limit(1)
    return rows.length > 0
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

  async deletePending(taskId: bigint, tx: Tx): Promise<void> {
    await tx.delete(taskInstances).where(and(eq(taskInstances.taskId, taskId), isNull(taskInstances.completedAt)))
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
