import type { TaskInstanceItemsRepository } from '@/api/taskInstances/taskInstanceItems.repository'
import type { TaskInstanceItem } from '@/api/taskInstances/taskInstanceItems.types'
import type { TaskInstancesRepository } from '@/api/taskInstances/taskInstances.repository'
import type { TaskInstance } from '@/api/taskInstances/taskInstances.types'
import { withActor } from '@/lib/actor'

export interface ItemChange {
  item: TaskInstanceItem
  instance: TaskInstance
  instanceChanged: boolean // auto-completed by ticking, or reopened by un-ticking
}

export class TaskInstanceItemsService {
  constructor(
    private readonly repo: TaskInstanceItemsRepository,
    private readonly instancesRepo: TaskInstancesRepository,
  ) {}

  /** null = instance not found. */
  async readItems(instanceId: bigint): Promise<TaskInstanceItem[] | null> {
    if (!(await this.instancesRepo.readOne(instanceId))) return null
    return this.repo.readByInstances([instanceId])
  }

  /** Tick an item off. null = item not found under this instance. */

  async completeItem(
    instanceId: bigint,
    itemId: bigint,
    completedBy: bigint,
    actorId: number,
    now = new Date(),
  ): Promise<ItemChange | null> {
    return withActor(actorId, async (tx) => {
      const instance = await this.instancesRepo.lockOne(instanceId, tx) // lock first, always
      if (!instance) return null
      const current = await this.repo.readOne(itemId, tx)
      if (!current || current.taskInstanceId !== instanceId) return null
      if (current.isCompleted) return { item: current, instance, instanceChanged: false } // idempotent

      const item = await this.repo.update(itemId, { isCompleted: true, completedBy, completedAt: now }, actorId, tx)
      if (!item) return null

      if (instance.status === 'pending' && (await this.repo.countIncomplete(instanceId, tx)) === 0) {
        const done = await this.instancesRepo.update(
          instanceId,
          { status: 'completed', completedBy, completedAt: now },
          actorId,
          tx,
        )
        if (done) return { item, instance: done, instanceChanged: true }
      }
      return { item, instance, instanceChanged: false }
    })
  }

  async reopenItem(instanceId: bigint, itemId: bigint, actorId: number): Promise<ItemChange | null> {
    return withActor(actorId, async (tx) => {
      let instance = await this.instancesRepo.lockOne(instanceId, tx)
      if (!instance) return null
      const current = await this.repo.readOne(itemId, tx)
      if (!current || current.taskInstanceId !== instanceId) return null
      if (!current.isCompleted) return { item: current, instance, instanceChanged: false }

      let instanceChanged = false
      if (instance.status === 'completed') {
        // Un-ticking an item of a completed instance reopens the instance first (the DB guard requires it).
        const reopened = await this.instancesRepo.update(
          instanceId,
          { status: 'pending', completedBy: null, completedAt: null },
          actorId,
          tx,
        )
        if (!reopened) return null
        instance = reopened
        instanceChanged = true
      }

      const item = await this.repo.update(
        itemId,
        { isCompleted: false, completedBy: null, completedAt: null },
        actorId,
        tx,
      )
      return item ? { item, instance, instanceChanged } : null
    })
  }

  async updateNotes(
    instanceId: bigint,
    itemId: bigint,
    notes: string | null,
    actorId: number,
  ): Promise<TaskInstanceItem | null> {
    if (!(await this.belongsToInstance(instanceId, itemId))) return null
    return this.repo.update(itemId, { notes }, actorId)
  }

  // Scopes /task-instances/:instanceId/items/:itemId so an item can't be touched through the wrong instance.
  private async belongsToInstance(instanceId: bigint, itemId: bigint): Promise<boolean> {
    const item = await this.repo.readOne(itemId)
    return item !== null && item.taskInstanceId === instanceId
  }
}
