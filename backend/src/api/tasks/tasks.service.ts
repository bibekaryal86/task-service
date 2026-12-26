import type { IncludeHistory } from 'task-service-common'

import type { NotificationConfigsRepository } from '@/api/notificationConfigs/notificationConfigs.repository'
import type { NotificationConfig } from '@/api/notificationConfigs/notificationConfigs.types'
import type { TaskInstancesRepository } from '@/api/taskInstances/taskInstances.repository'
import type { TaskInstance } from '@/api/taskInstances/taskInstances.types'
import type { TaskItemsRepository } from '@/api/tasks/taskItems.repository'
import type { TaskItem } from '@/api/tasks/taskItems.types'
import type { TasksRepository } from '@/api/tasks/tasks.repository'
import type { Task, TaskFilter } from '@/api/tasks/tasks.types'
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

  async readTasks(pageNumber: number, perPage: number, filter: TaskFilter = {}): Promise<PaginatedResult<Task>> {
    return this.repo.read(pageNumber, perPage, filter)
  }

  async readTask(
    id: bigint,
    includeInstances: boolean,
    includeItems: boolean,
    includeConfigs: boolean,
    historyQuery: IncludeHistory | null,
  ): Promise<{
    task: Task
    instances: TaskInstance[]
    items: TaskItem[]
    configs: NotificationConfig[]
    history: AuditLog[]
  } | null> {
    const task = await this.repo.readOne(id)
    if (!task) return null

    const [instances, items, configs, { content }] = await Promise.all([
      includeInstances ? this.instancesRepo.readByTask(id, ['pending', 'completed', 'skipped']) : [],
      includeItems ? this.itemsRepo.readByTask(id) : [],
      includeConfigs ? this.configsRepo.readByTask(id) : [],
      historyQuery
        ? this.auditRepo.readByRecord('task_instances', id, historyQuery.historyPage, historyQuery.historyLimit)
        : { content: [] },
    ])

    return { task, instances, items, configs, history: content }
  }

  async readTaskAreas(): Promise<string[]> {
    return this.repo.readTaskAreas()
  }

  async deleteTask(id: bigint, actorId: number): Promise<boolean> {
    return this.repo.delete(id, actorId)
  }
}
