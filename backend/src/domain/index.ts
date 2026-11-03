import { MembersRepository } from '@/api/members/members.repository'
import { NotificationConfigsRepository } from '@/api/notificationConfigs/notificationConfigs.repository'
import { TaskInstanceItemsRepository } from '@/api/taskInstances/taskInstanceItems.repository'
import { TaskInstancesRepository } from '@/api/taskInstances/taskInstances.repository'
import { TaskItemsRepository } from '@/api/tasks/taskItems.repository'
import { TasksRepository } from '@/api/tasks/tasks.repository'
import { TaskLifecycleService } from '@/domain/taskLifecycle.service'

export const createTaskLifecycle = () =>
  new TaskLifecycleService(
    new TasksRepository(),
    new TaskItemsRepository(),
    new NotificationConfigsRepository(),
    new TaskInstancesRepository(),
    new TaskInstanceItemsRepository(),
    new MembersRepository(),
  )
