import type { TaskItemsRepository } from '@/api/tasks/taskItems.repository'
import type { TaskItem, TaskItemCreate, TaskItemUpdate } from '@/api/tasks/taskItems.types'
import type { TasksRepository } from '@/api/tasks/tasks.repository'

export class TaskItemsService {
  constructor(
    private readonly repo: TaskItemsRepository,
    private readonly tasksRepo: TasksRepository,
  ) {}

  /** null = task not found. */
  async readItems(taskId: bigint, activeOnly = false): Promise<TaskItem[] | null> {
    if (!(await this.tasksRepo.readOne(taskId))) return null
    return this.repo.readByTask(taskId, activeOnly)
  }

  /** null = task not found. */
  async createItem(taskId: bigint, data: Omit<TaskItemCreate, 'taskId'>, actorId: number): Promise<TaskItem | null> {
    if (!(await this.tasksRepo.readOne(taskId))) return null
    return this.repo.create({ ...data, taskId }, actorId)
  }

  /** null = item not found under this task. */
  async updateItem(taskId: bigint, itemId: bigint, changes: TaskItemUpdate, actorId: number): Promise<TaskItem | null> {
    if (!(await this.belongsToTask(taskId, itemId))) return null
    return this.repo.update(itemId, changes, actorId)
  }

  async deleteItem(taskId: bigint, itemId: bigint, actorId: number): Promise<boolean> {
    if (!(await this.belongsToTask(taskId, itemId))) return false
    return this.repo.delete(itemId, actorId)
  }

  // Scopes /tasks/:taskId/items/:itemId so an item can't be touched through the wrong task
  private async belongsToTask(taskId: bigint, itemId: bigint): Promise<boolean> {
    const item = await this.repo.readOne(itemId)
    return item !== null && item.taskId === taskId
  }
}
