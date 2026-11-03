import type { TaskInstanceItemsRepository } from '@/api/taskInstances/taskInstanceItems.repository'
import type { TaskItemsRepository } from '@/api/tasks/taskItems.repository'
import type { TaskItem, TaskItemCreate, TaskItemUpdate } from '@/api/tasks/taskItems.types'
import type { TasksRepository } from '@/api/tasks/tasks.repository'
import { withActor } from '@/lib/actor'

export class TaskItemsService {
  constructor(
    private readonly repo: TaskItemsRepository,
    private readonly tasksRepo: TasksRepository,
    private readonly instanceItemsRepo: TaskInstanceItemsRepository,
  ) {}

  /** null = task not found. */
  async readItems(taskId: bigint, activeOnly = false): Promise<TaskItem[] | null> {
    if (!(await this.tasksRepo.readOne(taskId))) return null
    return this.repo.readByTask(taskId, activeOnly)
  }

  /** null = task not found. */
  async createItem(taskId: bigint, data: Omit<TaskItemCreate, 'taskId'>, actorId: number): Promise<TaskItem | null> {
    return withActor(actorId, async (tx) => {
      if (!(await this.tasksRepo.readOne(taskId, tx))) return null
      const item = await this.repo.create({ ...data, taskId }, actorId, tx)
      if (item.isActive) await this.instanceItemsRepo.addItemToFuture(item, new Date(), actorId, tx)
      return item
    })
  }

  /** null = item not found under this task. */
  async updateItem(
    taskId: bigint,
    itemId: bigint,
    changes: TaskItemUpdate,
    actorId: number,
    now = new Date(),
  ): Promise<TaskItem | null> {
    return withActor(actorId, async (tx) => {
      const current = await this.repo.readOne(itemId, tx)
      if (!current || current.taskId !== taskId) return null

      const updated = await this.repo.update(itemId, changes, actorId, tx)
      if (!updated) return null

      if (current.isActive && !updated.isActive) {
        await this.instanceItemsRepo.removeItemFromFuture(itemId, now, actorId, tx)
      } else if (!current.isActive && updated.isActive) {
        await this.instanceItemsRepo.addItemToFuture(updated, now, actorId, tx)
      } else if (updated.isActive) {
        await this.instanceItemsRepo.syncItemToFuture(
          itemId,
          {
            ...(updated.title !== current.title && { title: updated.title }),
            ...(updated.position !== current.position && { position: updated.position }),
          },
          now,
          actorId,
          tx,
        )
      }
      return updated
    })
  }

  /** Hard delete works only if no past instance used the item (23503 -> 409). Otherwise retire it. */
  async deleteItem(taskId: bigint, itemId: bigint, actorId: number): Promise<boolean> {
    return withActor(actorId, async (tx) => {
      const current = await this.repo.readOne(itemId, tx)
      if (!current || current.taskId !== taskId) return false
      await this.instanceItemsRepo.removeItemFromFuture(itemId, new Date(), actorId, tx)
      return this.repo.delete(itemId, actorId, tx)
    })
  }
}
