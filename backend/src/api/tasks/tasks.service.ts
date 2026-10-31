import type { TaskItemsService } from '@/api/tasks/taskItems.service'
import type { TaskItem } from '@/api/tasks/taskItems.types'
import type { TasksRepository } from '@/api/tasks/tasks.repository'
import type { Task, TaskCreate, TaskUpdate } from '@/api/tasks/tasks.types'
import type { AuditLogsRepository } from '@/database/repository/audit'
import type { AuditLog } from '@/database/schema'
import type { PaginatedResult } from '@/types'

export class TasksService {
  constructor(
    private readonly repo: TasksRepository,
    private readonly auditRepo: AuditLogsRepository,
    private readonly itemsService: TaskItemsService,
  ) {}

  async createTask(data: TaskCreate, actorId: number): Promise<Task> {
    return this.repo.create(data, actorId)
  }

  async readTasks(pageNumber: number, perPage: number): Promise<PaginatedResult<Task>> {
    return this.repo.read(pageNumber, perPage)
  }

  async readTask(
    id: bigint,
    includeItems: boolean,
    includeHistory: boolean,
  ): Promise<{ task: Task; items: TaskItem[] | null; history: AuditLog[] } | null> {
    const task = await this.repo.readOne(id)
    if (!task) return null

    const [items, history] = await Promise.all([
      includeItems ? this.itemsService.readItems(id) : [],
      includeHistory ? this.auditRepo.readByRecord('tasks', id) : [],
    ])

    return { task, items, history }
  }

  async updateTask(id: bigint, changes: TaskUpdate, actorId: number): Promise<Task | null> {
    return this.repo.update(id, changes, actorId)
  }

  async deleteTask(id: bigint, actorId: number): Promise<boolean> {
    return this.repo.delete(id, actorId)
  }
}
