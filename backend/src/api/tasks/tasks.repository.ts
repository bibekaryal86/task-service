import { asc, eq, and, gt, inArray, sql, type SQL, like, arrayOverlaps } from 'drizzle-orm'

import type { Task, TaskCreate, TaskFilter, TaskUpdate } from '@/api/tasks/tasks.types'
import { db } from '@/database/drizzle'
import type { Repository } from '@/database/repository'
import { tasks } from '@/database/schema'
import { NotImplementedError } from '@/errors'
import { runAsActor, type Tx } from '@/lib/actor'
import type { PaginatedResult } from '@/types'

export class TasksRepository implements Repository<Task, TaskCreate, TaskUpdate, bigint> {
  constructor(private readonly database: typeof db = db) {}

  async create(task: TaskCreate, actorId: number, tx?: Tx): Promise<Task> {
    return runAsActor(actorId, tx, async (t) => {
      const [created] = await t.insert(tasks).values(task).returning()
      if (!created) throw new Error('Failed to create task')
      return created
    })
  }

  async readAll(): Promise<Task[]> {
    throw new NotImplementedError()
  }

  async read(pageNumber: number, perPage: number, filter: TaskFilter = {}): Promise<PaginatedResult<Task>> {
    pageNumber = Math.max(1, pageNumber)
    perPage = Math.max(1, perPage)

    const conditions: SQL[] = []
    if (filter.assignedTo !== undefined) conditions.push(eq(tasks.assignedTo, filter.assignedTo))
    if (filter.isActive !== undefined) conditions.push(eq(tasks.isActive, filter.isActive))
    if (filter.recurrence !== undefined) {
      conditions.push(filter.recurrence === 0 ? eq(tasks.recurrence, 0) : gt(tasks.recurrence, 0))
    }
    if (filter.title !== undefined) conditions.push(like(tasks.title, `%${filter.title}%`))
    if (filter.taskArea !== undefined && filter.taskArea.length > 0) {
      conditions.push(arrayOverlaps(tasks.taskArea, filter.taskArea))
    }
    const where = conditions.length > 0 ? and(...conditions) : undefined

    const [totalItems, data] = await Promise.all([
      this.database.$count(tasks, where),
      this.database
        .select()
        .from(tasks)
        .where(where)
        .orderBy(asc(tasks.title), asc(tasks.id)) // id as tiebreaker keeps pages stable
        .limit(perPage)
        .offset((pageNumber - 1) * perPage),
    ])

    const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / perPage)

    return {
      content: data,
      pagination: { totalItems, totalPages, pageNumber, perPage },
    }
  }

  async readOne(id: bigint, tx?: Tx): Promise<Task | null> {
    const [task] = await (tx ?? this.database).select().from(tasks).where(eq(tasks.id, id)).limit(1)
    return task ?? null
  }

  async readMany(ids: bigint[], tx?: Tx): Promise<Task[]> {
    return (tx ?? this.database).select().from(tasks).where(inArray(tasks.id, ids))
  }

  async readSchedulableIds(): Promise<bigint[]> {
    const rows = await this.database
      .select({ id: tasks.id })
      .from(tasks)
      .where(and(eq(tasks.isActive, true), gt(tasks.recurrence, 0)))
      .orderBy(asc(tasks.id))
    return rows.map((r) => r.id)
  }

  async readTaskAreas(): Promise<string[]> {
    const rows = await this.database
      .selectDistinct({
        taskArea: sql<string>`unnest(${tasks.taskArea})`,
      })
      .from(tasks)
      .orderBy(asc(sql<string>`unnest(${tasks.taskArea})`))
    return rows.map((row) => row.taskArea)
  }

  async update(id: bigint, changes: TaskUpdate, actorId: number, tx?: Tx): Promise<Task | null> {
    return runAsActor(actorId, tx, async (t) => {
      const [updated] = await t
        .update(tasks)
        .set({ ...changes })
        .where(eq(tasks.id, id))
        .returning()
      return updated ?? null
    })
  }

  async delete(id: bigint, actorId: number, tx?: Tx): Promise<boolean> {
    return runAsActor(actorId, tx, async (t) => {
      const [deleted] = await t.delete(tasks).where(eq(tasks.id, id)).returning({ id: tasks.id })
      return deleted !== undefined
    })
  }

  /** Row lock for edit and materialize paths. skipLocked: return null instead of waiting. */
  async lockOne(id: bigint, tx: Tx, skipLocked = false): Promise<Task | null> {
    const query = tx.select().from(tasks).where(eq(tasks.id, id)).limit(1)
    const [task] = await (skipLocked ? query.for('update', { skipLocked: true }) : query.for('update'))
    return task ?? null
  }
}
