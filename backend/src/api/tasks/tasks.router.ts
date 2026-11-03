import { Router } from 'express'

import { MembersRepository } from '@/api/members/members.repository'
import { NotificationConfigsController } from '@/api/notificationConfigs/notificationConfig.controller'
import { NotificationConfigsRepository } from '@/api/notificationConfigs/notificationConfigs.repository'
import { NotificationConfigsService } from '@/api/notificationConfigs/notificationConfigs.service'
import { TaskInstanceItemsRepository } from '@/api/taskInstances/taskInstanceItems.repository'
import { TaskInstancesRepository } from '@/api/taskInstances/taskInstances.repository'
import { TaskItemsController } from '@/api/tasks/taskItems.controller'
import { TaskItemsRepository } from '@/api/tasks/taskItems.repository'
import { TaskItemsService } from '@/api/tasks/taskItems.service'
import { TasksController } from '@/api/tasks/tasks.controller'
import { TasksRepository } from '@/api/tasks/tasks.repository'
import { TasksService } from '@/api/tasks/tasks.service'
import { AuditLogsRepository } from '@/database/repository/audit'
import { TaskLifecycleService } from '@/domain/taskLifecycle.service'
import { handleRoute } from '@/lib/requestResponse'
import { requirePermission } from '@/middleware/security'

const membersRepository = new MembersRepository()
const tasksRepository = new TasksRepository()
const taskItemsRepository = new TaskItemsRepository()
const taskInstancesRepository = new TaskInstancesRepository()
const taskInstanceItemsRepository = new TaskInstanceItemsRepository()
const notificationConfigsRepository = new NotificationConfigsRepository()
const auditLogRepository = new AuditLogsRepository()
const notificationConfigsService = new NotificationConfigsService(notificationConfigsRepository, tasksRepository)
const tasksService = new TasksService(
  tasksRepository,
  auditLogRepository,
  taskItemsRepository,
  taskInstancesRepository,
  notificationConfigsRepository,
)
const taskItemsService = new TaskItemsService(taskItemsRepository, tasksRepository, taskInstanceItemsRepository)
const taskLifecycleService = new TaskLifecycleService(
  tasksRepository,
  taskItemsRepository,
  notificationConfigsRepository,
  taskInstancesRepository,
  taskInstanceItemsRepository,
  membersRepository,
)
const tasksController = new TasksController(tasksService, taskLifecycleService)
const taskItemsController = new TaskItemsController(taskItemsService)
const notificationConfigsController = new NotificationConfigsController(notificationConfigsService)

export const tasksRouterV1 = Router()

// tasks
tasksRouterV1.post('/', requirePermission('TASKSVC_TASK_CREATE'), handleRoute(tasksController.createTask))
tasksRouterV1.get('/', requirePermission('TASKSVC_TASK_READ'), handleRoute(tasksController.readTasks))
tasksRouterV1.get('/:id', requirePermission('TASKSVC_TASK_READ'), handleRoute(tasksController.readTask))
tasksRouterV1.patch('/:id', requirePermission('TASKSVC_TASK_UPDATE'), handleRoute(tasksController.updateTask))
tasksRouterV1.delete('/:id', requirePermission('TASKSVC_TASK_DELETE'), handleRoute(tasksController.deleteTask))

// task items (nested under a task; params are :taskId and :itemId)
tasksRouterV1.post(
  '/:taskId/items',
  requirePermission('TASKSVC_TASK_ITEM_CREATE'),
  handleRoute(taskItemsController.createTaskItem),
)
tasksRouterV1.get(
  '/:taskId/items',
  requirePermission('TASKSVC_TASK_ITEM_READ'),
  handleRoute(taskItemsController.readTaskItems),
)
tasksRouterV1.patch(
  '/:taskId/items/:itemId',
  requirePermission('TASKSVC_TASK_ITEM_UPDATE'),
  handleRoute(taskItemsController.updateTaskItem),
)
tasksRouterV1.delete(
  '/:taskId/items/:itemId',
  requirePermission('TASKSVC_TASK_ITEM_DELETE'),
  handleRoute(taskItemsController.deleteTaskItem),
)

// notification configs
tasksRouterV1.post(
  '/:taskId/notification-configs',
  requirePermission('TASKSVC_NOTIFICATION_CONFIG_CREATE'),
  handleRoute(notificationConfigsController.createConfig),
)
tasksRouterV1.get(
  '/:taskId/notification-configs',
  requirePermission('TASKSVC_NOTIFICATION_CONFIG_READ'),
  handleRoute(notificationConfigsController.readConfigs),
)
tasksRouterV1.patch(
  '/:taskId/notification-configs/:configId',
  requirePermission('TASKSVC_NOTIFICATION_CONFIG_UPDATE'),
  handleRoute(notificationConfigsController.updateConfig),
)
tasksRouterV1.delete(
  '/:taskId/notification-configs/:configId',
  requirePermission('TASKSVC_NOTIFICATION_CONFIG_DELETE'),
  handleRoute(notificationConfigsController.deleteConfig),
)
