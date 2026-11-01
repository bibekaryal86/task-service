import { Router } from 'express'

import { TaskInstanceItemsController } from '@/api/taskInstances/taskInstanceItems.controller'
import { TaskInstanceItemsRepository } from '@/api/taskInstances/taskInstanceItems.repository'
import { TaskInstancesController } from '@/api/taskInstances/taskInstances.controller'
import { TaskInstancesRepository } from '@/api/taskInstances/taskInstances.repository'
import { TaskInstancesService } from '@/api/taskInstances/taskInstances.service'
import { TaskInstanceItemsService } from '@/api/taskInstances/taskInstanceTypes.service'
import { TasksRepository } from '@/api/tasks/tasks.repository'
import { AuditLogsRepository } from '@/database/repository/audit'
import { handleRoute } from '@/lib/requestResponse'
import { requirePermission } from '@/middleware/security'

const tasksRepository = new TasksRepository()
const instancesRepository = new TaskInstancesRepository()
const instanceItemsRepository = new TaskInstanceItemsRepository()
const auditLogRepository = new AuditLogsRepository()

const instancesService = new TaskInstancesService(
  instancesRepository,
  instanceItemsRepository,
  tasksRepository,
  auditLogRepository,
)
const instanceItemsService = new TaskInstanceItemsService(instanceItemsRepository, instancesRepository)

const instancesController = new TaskInstancesController(instancesService)
const instanceItemsController = new TaskInstanceItemsController(instanceItemsService)

export const taskInstancesRouterV1 = Router()

// task instances
taskInstancesRouterV1.post(
  '/',
  requirePermission('TASKSVC_TASK_INSTANCE_CREATE'),
  handleRoute(instancesController.createTaskInstance),
)
taskInstancesRouterV1.get(
  '/',
  requirePermission('TASKSVC_TASK_INSTANCE_READ'),
  handleRoute(instancesController.readTaskInstances),
)
taskInstancesRouterV1.get(
  '/:id',
  requirePermission('TASKSVC_TASK_INSTANCE_READ'),
  handleRoute(instancesController.readTaskInstance),
)
taskInstancesRouterV1.patch(
  '/:id',
  requirePermission('TASKSVC_TASK_INSTANCE_UPDATE'),
  handleRoute(instancesController.updateTaskInstance),
)
taskInstancesRouterV1.delete(
  '/:id',
  requirePermission('TASKSVC_TASK_INSTANCE_DELETE'),
  handleRoute(instancesController.deleteTaskInstance),
)
taskInstancesRouterV1.patch(
  '/:id/complete',
  requirePermission('TASKSVC_TASK_INSTANCE_UPDATE'),
  handleRoute(instancesController.completeTaskInstance),
)
taskInstancesRouterV1.patch(
  '/:id/skip',
  requirePermission('TASKSVC_TASK_INSTANCE_UPDATE'),
  handleRoute(instancesController.skipTaskInstance),
)
taskInstancesRouterV1.patch(
  '/:id/reopen',
  requirePermission('TASKSVC_TASK_INSTANCE_UPDATE'),
  handleRoute(instancesController.reopenTaskInstance),
)

// checklist items (nested; params are :instanceId and :itemId)
taskInstancesRouterV1.get(
  '/:taskInstanceId/items',
  requirePermission('TASKSVC_TASK_INSTANCE_ITEM_READ'),
  handleRoute(instanceItemsController.readTaskInstanceItems),
)
taskInstancesRouterV1.patch(
  '/:taskInstanceId/items/:itemId',
  requirePermission('TASKSVC_TASK_INSTANCE_ITEM_UPDATE'),
  handleRoute(instanceItemsController.updateTaskInstanceItemNotes),
)
taskInstancesRouterV1.patch(
  '/:taskInstanceId/items/:itemId/complete',
  requirePermission('TASKSVC_TASK_INSTANCE_ITEM_UPDATE'),
  handleRoute(instanceItemsController.completeTaskInstanceItem),
)
taskInstancesRouterV1.patch(
  '/:taskInstanceId/items/:itemId/reopen',
  requirePermission('TASKSVC_TASK_INSTANCE_ITEM_UPDATE'),
  handleRoute(instanceItemsController.reopenTaskInstanceItem),
)
