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
import { runAsActor, type Tx } from '@/lib/actor'
import type { PaginatedResult } from '@/types'

export class NotificationConfigsRepository implements Repository<
  NotificationConfig,
  NotificationConfigCreate,
  NotificationConfigUpdate
> {
  constructor(private readonly database: typeof db = db) {}

  async create(data: NotificationConfigCreate, actorId: number, tx?: Tx): Promise<NotificationConfig> {
    return runAsActor(actorId, tx, async (t) => {
      const [created] = await t.insert(notificationConfigs).values(data).returning()
      if (!created) throw new Error('Failed to create notification config')
      return created
    })
  }

  async createMany(
    taskId: bigint,
    configs: { leadTime: string; sendTime: string }[],
    actorId: number,
    tx?: Tx,
  ): Promise<NotificationConfig[]> {
    if (configs.length === 0) return []
    return runAsActor(actorId, tx, (t) =>
      t
        .insert(notificationConfigs)
        .values(configs.map((c) => ({ taskId, ...c })))
        .returning(),
    )
  }

  readAll(): Promise<NotificationConfig[]> {
    throw new NotImplementedError()
  }

  read(_pageNumber: number, _perPage: number): Promise<PaginatedResult<NotificationConfig>> {
    throw new NotImplementedError()
  }

  async readOne(id: bigint, tx?: Tx): Promise<NotificationConfig | null> {
    const [config] = await (tx ?? this.database)
      .select()
      .from(notificationConfigs)
      .where(eq(notificationConfigs.id, id))
      .limit(1)
    return config ?? null
  }

  /** Main read path. A task has only a handful of configs, so no pagination. */
  async readByTask(taskId: bigint, isActive = false, tx?: Tx): Promise<NotificationConfig[]> {
    return (tx ?? this.database)
      .select()
      .from(notificationConfigs)
      .where(
        isActive
          ? and(eq(notificationConfigs.taskId, taskId), eq(notificationConfigs.isActive, true))
          : eq(notificationConfigs.taskId, taskId),
      )
      .orderBy(asc(notificationConfigs.leadTime), asc(notificationConfigs.sendTime), asc(notificationConfigs.id))
  }

  async update(
    id: bigint,
    changes: NotificationConfigUpdate,
    actorId: number,
    tx?: Tx,
  ): Promise<NotificationConfig | null> {
    return runAsActor(actorId, tx, async (t) => {
      const [updated] = await t
        .update(notificationConfigs)
        .set({ ...changes })
        .where(eq(notificationConfigs.id, id))
        .returning()
      return updated ?? null
    })
  }

  async delete(id: bigint, actorId: number, tx?: Tx): Promise<boolean> {
    return runAsActor(actorId, tx, async (t) => {
      const [deleted] = await t
        .delete(notificationConfigs)
        .where(eq(notificationConfigs.id, id))
        .returning({ id: notificationConfigs.id })
      return deleted !== undefined
    })
  }
}
