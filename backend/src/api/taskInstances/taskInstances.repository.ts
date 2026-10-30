import { and, asc, eq, gte, lte, type SQL } from 'drizzle-orm'

import type {
  TaskInstance,
  TaskInstanceCreate,
  TaskInstanceFilter,
  TaskInstanceUpdate,
} from '@/api/taskInstances/taskInstances.types'
import { db } from '@/database/drizzle'
import type { Repository } from '@/database/repository'
import { taskInstances } from '@/database/schema'
import { withActor } from '@/lib/actor'
import type { PaginatedResult } from '@/types'

export class TaskInstancesRepository implements Repository<
  TaskInstance,
  TaskInstanceCreate,
  TaskInstanceUpdate,
  bigint
> {
  constructor(private readonly database: typeof db = db) {}

  async create(data: TaskInstanceCreate, actorId: number): Promise<TaskInstance> {
    return withActor(actorId, async (tx) => {
      const [created] = await tx
        .insert(taskInstances)
        // originalAssignedTo is a placeholder: trg_task_instances_validate overwrites it with the task's assignee
        .values({ ...data, originalAssignedTo: data.assignedTo })
        .returning()
      if (!created) throw new Error('Failed to create task instance...')
      return created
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

  readAll(): Promise<TaskInstance[]> {
    throw new Error('Not implemented')
  }
}
