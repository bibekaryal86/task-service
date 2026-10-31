import type { TaskInstanceItemsRepository } from '@/api/taskInstances/taskInstanceItems.repository'
import type { TaskInstanceItem } from '@/api/taskInstances/taskInstanceItems.types'
import type { TaskInstancesRepository } from '@/api/taskInstances/taskInstances.repository'

export class TaskInstanceItemsService {
  constructor(
    private readonly repo: TaskInstanceItemsRepository,
    private readonly instancesRepo: TaskInstancesRepository,
  ) {}

  /** null = instance not found. */
  async readItems(instanceId: bigint): Promise<TaskInstanceItem[] | null> {
    if (!(await this.instancesRepo.readOne(instanceId))) return null
    return this.repo.readByInstance(instanceId)
  }

  /** Tick an item off. null = item not found under this instance. */
  async completeItem(
    instanceId: bigint,
    itemId: bigint,
    completedBy: bigint,
    actorId: number,
  ): Promise<TaskInstanceItem | null> {
    if (!(await this.belongsToInstance(instanceId, itemId))) return null
    return this.repo.update(itemId, { isCompleted: true, completedBy, completedAt: new Date() }, actorId)
  }

  /** Un-tick an item. Fails with 23514 if the instance is already completed (DB trigger). */
  async reopenItem(instanceId: bigint, itemId: bigint, actorId: number): Promise<TaskInstanceItem | null> {
    if (!(await this.belongsToInstance(instanceId, itemId))) return null
    return this.repo.update(itemId, { isCompleted: false, completedBy: null, completedAt: null }, actorId)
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
