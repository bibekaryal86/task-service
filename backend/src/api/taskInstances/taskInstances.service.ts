import type { IncludeHistory } from 'task-service-common'

import type { TaskInstanceItemsRepository } from '@/api/taskInstances/taskInstanceItems.repository'
import type { TaskInstanceItem } from '@/api/taskInstances/taskInstanceItems.types'
import type { TaskInstancesRepository } from '@/api/taskInstances/taskInstances.repository'
import type {
  TaskInstance,
  TaskInstanceCreate,
  TaskInstanceEditable,
  TaskInstanceFilter,
} from '@/api/taskInstances/taskInstances.types'
import type { TasksRepository } from '@/api/tasks/tasks.repository'
import type { Task } from '@/api/tasks/tasks.types'
import type { AuditLogsRepository } from '@/database/repository/audit'
import type { AuditLog } from '@/database/schema'
import { withActor } from '@/lib/actor'
import type { PaginatedResult } from '@/types'

export class TaskInstancesService {
  constructor(
    private readonly repo: TaskInstancesRepository,
    private readonly itemsRepo: TaskInstanceItemsRepository,
    private readonly tasksRepo: TasksRepository,
    private readonly auditRepo: AuditLogsRepository,
  ) {}

  /** null = task not found. */
  async createTaskInstance(
    taskId: bigint,
    data: TaskInstanceCreate,
    actorId: number,
  ): Promise<{ instance: TaskInstance; items: TaskInstanceItem[] } | null> {
    const task = await this.tasksRepo.readOne(taskId)
    if (!task) return null

    return this.repo.createWithItems(
      taskId,
      {
        ...data,
        assignedTo: data.assignedTo ?? task.assignedTo,
      },
      actorId,
    )
  }

  async readTaskInstances(
    pageNumber: number,
    perPage: number,
    filter: TaskInstanceFilter = {},
  ): Promise<PaginatedResult<TaskInstance>> {
    return this.repo.read(pageNumber, perPage, filter)
  }

  async readByTask(
    taskId: bigint,
    isPendingOnly: boolean,
    isCompletedAndSkippedOnly: boolean,
  ): Promise<TaskInstance[]> {
    return this.repo.readByTask(taskId, isPendingOnly, isCompletedAndSkippedOnly)
  }

  // deprecated, use tasks.service.ts
  async readTask(taskId: bigint): Promise<Task | null> {
    return this.tasksRepo.readOne(taskId)
  }

  async readTasks(taskIds: bigint[]): Promise<Task[]> {
    return this.tasksRepo.readMany(taskIds)
  }

  async readTaskInstance(
    id: bigint,
    includeItems: boolean,
    historyQuery: IncludeHistory | null,
  ): Promise<{ instance: TaskInstance; items: TaskInstanceItem[]; history: AuditLog[] } | null> {
    const instance = await this.repo.readOne(id)
    if (!instance) return null

    const [items, { content }] = await Promise.all([
      includeItems ? this.itemsRepo.readByInstances([id]) : [],
      historyQuery
        ? this.auditRepo.readByRecord('task_instances', id, historyQuery.historyPage, historyQuery.historyLimit)
        : { content: [] },
    ])

    return { instance, items, history: content }
  }

  async readTaskInstanceItems(instanceIds: bigint[]): Promise<TaskInstanceItem[]> {
    return this.itemsRepo.readByInstances(instanceIds)
  }

  async updateInstance(id: bigint, changes: TaskInstanceEditable, actorId: number): Promise<TaskInstance | null> {
    return this.repo.update(id, changes, actorId)
  }

  /** Fails with 23514 if any item is still pending (DB trigger). */
  async completeInstance(
    id: bigint,
    completedBy: bigint,
    opts: { completeAllItems: boolean },
    actorId: number,
    now = new Date(),
  ): Promise<TaskInstance | null> {
    return withActor(actorId, async (tx) => {
      const instance = await this.repo.lockOne(id, tx)
      if (!instance) return null
      if (instance.status === 'completed') return instance // idempotent

      // Without the flag, pending items make the DB guard raise 23514 (400), as before.
      if (opts.completeAllItems) await this.itemsRepo.completeAll(id, completedBy, now, actorId, tx)

      return this.repo.update(id, { status: 'completed', completedBy, completedAt: now }, actorId, tx)
    })
  }

  async skipInstance(id: bigint, actorId: number): Promise<TaskInstance | null> {
    return this.repo.update(id, { status: 'skipped', completedBy: null, completedAt: null }, actorId)
  }

  async reopenInstance(id: bigint, actorId: number): Promise<TaskInstance | null> {
    return this.repo.update(id, { status: 'pending', completedBy: null, completedAt: null }, actorId)
  }

  async deleteInstance(id: bigint, actorId: number): Promise<boolean> {
    return this.repo.delete(id, actorId)
  }
}
