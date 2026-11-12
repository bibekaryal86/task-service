import type { NotificationConfigsRepository } from '@/api/notificationConfigs/notificationConfigs.repository'
import type {
  NotificationConfig,
  NotificationConfigCreate,
  NotificationConfigUpdate,
} from '@/api/notificationConfigs/notificationConfigs.types'
import type { TasksRepository } from '@/api/tasks/tasks.repository'

export class NotificationConfigsService {
  constructor(
    private readonly repo: NotificationConfigsRepository,
    private readonly tasksRepo: TasksRepository,
  ) {}

  /** null = task not found. */
  async readConfigs(taskId: bigint, isActive = false): Promise<NotificationConfig[] | null> {
    if (!(await this.tasksRepo.readOne(taskId))) return null
    return this.repo.readByTask(taskId, isActive)
  }

  /** null = task not found. A duplicate (lead time + send time) raises 23505 (409). */
  async createConfig(
    taskId: bigint,
    data: Omit<NotificationConfigCreate, 'taskId'>,
    actorId: number,
  ): Promise<NotificationConfig | null> {
    if (!(await this.tasksRepo.readOne(taskId))) return null
    return this.repo.create({ ...data, taskId }, actorId)
  }

  /** null = config not found under this task. */
  async updateConfig(
    taskId: bigint,
    configId: bigint,
    changes: NotificationConfigUpdate,
    actorId: number,
  ): Promise<NotificationConfig | null> {
    if (!(await this.belongsToTask(taskId, configId))) return null
    return this.repo.update(configId, changes, actorId)
  }

  /** Fails with 23503 (409) once the config has logs. Retire it with isActive = false instead. */
  async deleteConfig(taskId: bigint, configId: bigint, actorId: number): Promise<boolean> {
    if (!(await this.belongsToTask(taskId, configId))) return false
    return this.repo.delete(configId, actorId)
  }

  // Scopes /tasks/:taskId/notification-configs/:configId so a config can't be touched through the wrong task.
  private async belongsToTask(taskId: bigint, configId: bigint): Promise<boolean> {
    const config = await this.repo.readOne(configId)
    return config !== null && config.taskId === taskId
  }
}
