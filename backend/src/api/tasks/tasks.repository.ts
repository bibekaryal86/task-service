import { asc, eq } from 'drizzle-orm'

import type { Task, TaskCreate, TaskUpdate } from '@/api/tasks/tasks.types'
import { db } from '@/database/drizzle'
import type { Repository } from '@/database/repository'
import { tasks } from '@/database/schema'
import { withActor } from '@/lib/actor'
import type { PaginatedResult } from '@/types'

export class TasksRepository implements Repository<Task, TaskCreate, TaskUpdate, bigint> {
  constructor(private readonly database: typeof db = db) {}

  async create(task: TaskCreate, actorId: number): Promise<Task> {
    return withActor(actorId, async (tx) => {
      const [created] = await tx.insert(tasks).values(task).returning()
      if (!created) throw new Error('Failed to create task')
      return created
    })
  }

  async readAll(): Promise<Task[]> {
    return this.database.select().from(tasks).orderBy(asc(tasks.id))
  }

  async read(pageNumber: number, perPage: number): Promise<PaginatedResult<Task>> {
    pageNumber = Math.max(1, pageNumber)
    perPage = Math.max(1, perPage)

    const [totalItems, data] = await Promise.all([
      this.database.$count(tasks),
      this.database
        .select()
        .from(tasks)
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

  async readOne(id: bigint): Promise<Task | null> {
    const [task] = await this.database.select().from(tasks).where(eq(tasks.id, id)).limit(1)
    return task ?? null
  }

  async update(id: bigint, changes: TaskUpdate, actorId: number): Promise<Task | null> {
    return withActor(actorId, async (tx) => {
      const [updated] = await tx
        .update(tasks)
        .set({ ...changes })
        .where(eq(tasks.id, id))
        .returning()
      return updated ?? null
    })
  }

  async delete(id: bigint, actorId: number): Promise<boolean> {
    return withActor(actorId, async (tx) => {
      const [deleted] = await tx.delete(tasks).where(eq(tasks.id, id)).returning({ id: tasks.id })
      return deleted !== undefined
    })
  }
}
