import type { NotificationConfigsRepository } from '@/api/notificationConfigs/notificationConfigs.repository'
import type { NotificationConfig } from '@/api/notificationConfigs/notificationConfigs.types'
import type { TaskInstancesRepository } from '@/api/taskInstances/taskInstances.repository'
import type { TaskInstance } from '@/api/taskInstances/taskInstances.types'
import type { TaskItemsRepository } from '@/api/tasks/taskItems.repository'
import type { TaskItem } from '@/api/tasks/taskItems.types'
import type { TasksRepository } from '@/api/tasks/tasks.repository'
import type { Task, TaskUpdate } from '@/api/tasks/tasks.types'
import type { AuditLogsRepository } from '@/database/repository/audit'
import type { AuditLog } from '@/database/schema'
import type { PaginatedResult } from '@/types'

export class TasksService {
  constructor(
    private readonly repo: TasksRepository,
    private readonly auditRepo: AuditLogsRepository,
    private readonly itemsRepo: TaskItemsRepository,
    private readonly instancesRepo: TaskInstancesRepository,
    private readonly configsRepo: NotificationConfigsRepository,
  ) {}

  async readTasks(pageNumber: number, perPage: number): Promise<PaginatedResult<Task>> {
    return this.repo.read(pageNumber, perPage)
  }

  async readTask(
    id: bigint,
    includeInstances: boolean,
    includeItems: boolean,
    includeHistory: boolean,
    includeConfigs: boolean,
  ): Promise<{
    task: Task
    instances: TaskInstance[]
    items: TaskItem[]
    history: AuditLog[]
    configs: NotificationConfig[]
  } | null> {
    const task = await this.repo.readOne(id)
    if (!task) return null

    const [instances, items, history, configs] = await Promise.all([
      includeInstances ? this.instancesRepo.readByTask(id) : [],
      includeItems ? this.itemsRepo.readByTask(id) : [],
      includeHistory ? this.auditRepo.readByRecord('tasks', id) : [],
      includeConfigs ? this.configsRepo.readByTask(id) : [],
    ])

    return { task, instances, items, history, configs }
  }

  async updateTask(id: bigint, changes: TaskUpdate, actorId: number): Promise<Task | null> {
    return this.repo.update(id, changes, actorId)
  }

  async deleteTask(id: bigint, actorId: number): Promise<boolean> {
    return this.repo.delete(id, actorId)
  }
}
