import { and, asc, eq } from 'drizzle-orm'

import type {
  NotificationConfig,
  NotificationConfigCreate,
  NotificationConfigUpdate,
} from '@/api/notificationConfigs/notificationConfigs.types'
import { db } from '@/database/drizzle'
import type { Repository } from '@/database/repository'
import { notificationConfigs } from '@/database/schema'
import { NotImplementedError } from '@/errors'
import { withActor } from '@/lib/actor'
import type { PaginatedResult } from '@/types'

export class NotificationConfigsRepository implements Repository<
  NotificationConfig,
  NotificationConfigCreate,
  NotificationConfigUpdate,
  bigint
> {
  constructor(private readonly database: typeof db = db) {}

  async create(data: NotificationConfigCreate, actorId: number): Promise<NotificationConfig> {
    return withActor(actorId, async (tx) => {
      const [created] = await tx.insert(notificationConfigs).values(data).returning()
      if (!created) throw new Error('Failed to create notification config')
      return created
    })
  }

  async readOne(id: bigint): Promise<NotificationConfig | null> {
    const [config] = await this.database
      .select()
      .from(notificationConfigs)
      .where(eq(notificationConfigs.id, id))
      .limit(1)
    return config ?? null
  }

  /** Main read path. A task has only a handful of configs, so no pagination. */
  async readByTask(taskId: bigint, isActive = false): Promise<NotificationConfig[]> {
    return this.database
      .select()
      .from(notificationConfigs)
      .where(
        isActive
          ? and(eq(notificationConfigs.taskId, taskId), eq(notificationConfigs.isActive, true))
          : eq(notificationConfigs.taskId, taskId),
      )
      .orderBy(asc(notificationConfigs.leadTime), asc(notificationConfigs.sendTime), asc(notificationConfigs.id))
  }

  async update(id: bigint, changes: NotificationConfigUpdate, actorId: number): Promise<NotificationConfig | null> {
    return withActor(actorId, async (tx) => {
      const [updated] = await tx
        .update(notificationConfigs)
        .set({ ...changes })
        .where(eq(notificationConfigs.id, id))
        .returning()
      return updated ?? null
    })
  }

  async delete(id: bigint, actorId: number): Promise<boolean> {
    return withActor(actorId, async (tx) => {
      const [deleted] = await tx
        .delete(notificationConfigs)
        .where(eq(notificationConfigs.id, id))
        .returning({ id: notificationConfigs.id })
      return deleted !== undefined
    })
  }

  readAll(): Promise<NotificationConfig[]> {
    throw new NotImplementedError()
  }

  read(_pageNumber: number, _perPage: number): Promise<PaginatedResult<NotificationConfig>> {
    throw new NotImplementedError()
  }
}
