import { and, asc, eq, gte, lte, sql, type SQL } from 'drizzle-orm'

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
import { withActor } from '@/lib/actor'
import type { PaginatedResult } from '@/types'

export class TaskInstancesRepository implements Repository<
  TaskInstance,
  TaskInstanceCreate,
  TaskInstanceUpdate,
  bigint
> {
  constructor(private readonly database: typeof db = db) {}

  async createWithItems(
    taskId: bigint,
    data: TaskInstanceCreate,
    actorId: number,
  ): Promise<{ instance: TaskInstance; items: TaskInstanceItem[] }> {
    return withActor(actorId, async (tx) => {
      const [instance] = await tx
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

      const template = await tx
        .select()
        .from(taskItems)
        .where(and(eq(taskItems.taskId, instance.taskId), eq(taskItems.isActive, true)))
        .orderBy(asc(taskItems.position), asc(taskItems.id))

      const items =
        template.length === 0
          ? []
          : await tx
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

  async readOne(id: bigint): Promise<TaskInstance | null> {
    const [instance] = await this.database.select().from(taskInstances).where(eq(taskInstances.id, id)).limit(1)
    return instance ?? null
  }

  async readByTask(taskId: bigint): Promise<TaskInstance[]> {
    return this.database
      .select()
      .from(taskInstances)
      .where(eq(taskInstances.taskId, taskId))
      .orderBy(asc(taskInstances.dueDate), asc(taskInstances.id))
  }

  async update(id: bigint, changes: TaskInstanceUpdate, actorId: number): Promise<TaskInstance | null> {
    return withActor(actorId, async (tx) => {
      const [updated] = await tx
        .update(taskInstances)
        .set({ ...changes })
        .where(eq(taskInstances.id, id))
        .returning()
      return updated ?? null
    })
  }

  async delete(id: bigint, actorId: number): Promise<boolean> {
    return withActor(actorId, async (tx) => {
      const [deleted] = await tx
        .delete(taskInstances)
        .where(eq(taskInstances.id, id))
        .returning({ id: taskInstances.id })
      return deleted !== undefined
    })
  }

  async create(_data: TaskInstanceCreate, _actorId: number): Promise<TaskInstance> {
    throw new NotImplementedError()
  }

  readAll(): Promise<TaskInstance[]> {
    throw new NotImplementedError()
  }
}
