import type { TaskItemsService } from '@/api/tasks/taskItems.service'
import type { TaskItem } from '@/api/tasks/taskItems.types'
import type { TasksRepository } from '@/api/tasks/tasks.repository'
import type { Task, TaskCreate, TaskUpdate } from '@/api/tasks/tasks.types'
import type { PaginatedResult } from '@/types'

export class TasksService {
  constructor(
    private readonly repo: TasksRepository,
    private readonly itemsService: TaskItemsService,
  ) {}

  async createTask(data: TaskCreate, actorId: number): Promise<Task> {
    return this.repo.create(data, actorId)
  }

  async readTasks(pageNumber: number, perPage: number): Promise<PaginatedResult<Task>> {
    return this.repo.read(pageNumber, perPage)
  }

  async readTask(id: bigint, includeItems: boolean): Promise<{ task: Task; items?: TaskItem[] } | null> {
    const [task, items] = await Promise.all([
      this.repo.readOne(id),
      includeItems ? this.itemsService.readItems(id) : undefined,
    ])

    if (!task) return null
    return includeItems ? { task, items: items ?? [] } : { task }
  }

  async updateTask(id: bigint, changes: TaskUpdate, actorId: number): Promise<Task | null> {
    return this.repo.update(id, changes, actorId)
  }

  async deleteTask(id: bigint, actorId: number): Promise<boolean> {
    return this.repo.delete(id, actorId)
  }
}
