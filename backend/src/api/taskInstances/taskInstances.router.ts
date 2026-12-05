import { Router } from 'express'
import { permissions } from 'task-service-common'

import { MembersRepository } from '@/api/members/members.repository'
import { MembersService } from '@/api/members/members.service'
import { TaskInstanceItemsController } from '@/api/taskInstances/taskInstanceItems.controller'
import { TaskInstanceItemsRepository } from '@/api/taskInstances/taskInstanceItems.repository'
import { TaskInstanceItemsService } from '@/api/taskInstances/taskInstanceItems.service'
import { TaskInstancesController } from '@/api/taskInstances/taskInstances.controller'
import { TaskInstancesRepository } from '@/api/taskInstances/taskInstances.repository'
import { TaskInstancesService } from '@/api/taskInstances/taskInstances.service'
import { TasksRepository } from '@/api/tasks/tasks.repository'
import { membersCache } from '@/config/cache'
import { AuditLogsRepository } from '@/database/repository/audit'
import { handleRoute } from '@/lib/requestResponse'
import { requirePermission } from '@/middleware/security'
import { NotificationDispatchRepository } from '@/notifications/dispatch.repository'
import { createEmailSender } from '@/notifications/emailSender'
import { ManualNotificationService } from '@/notifications/manual'

const tasksRepository = new TasksRepository()
const instancesRepository = new TaskInstancesRepository()
const instanceItemsRepository = new TaskInstanceItemsRepository()
const auditLogRepository = new AuditLogsRepository()
const membersRepository = new MembersRepository()
const dispatchRepository = new NotificationDispatchRepository()

const instancesService = new TaskInstancesService(
  instancesRepository,
  instanceItemsRepository,
  tasksRepository,
  auditLogRepository,
)
const instanceItemsService = new TaskInstanceItemsService(instanceItemsRepository, instancesRepository)
const membersService = new MembersService(membersRepository, auditLogRepository, membersCache)
const manualNotifyService = new ManualNotificationService(
  instancesRepository,
  tasksRepository,
  membersRepository,
  dispatchRepository,
  createEmailSender(),
)
const instancesController = new TaskInstancesController(instancesService, membersService, manualNotifyService)
const instanceItemsController = new TaskInstanceItemsController(instanceItemsService, membersService)

export const taskInstancesRouterV1 = Router()

// task instances
taskInstancesRouterV1.post(
  '/',
  requirePermission(permissions.taskInstances.create),
  handleRoute(instancesController.createTaskInstance),
)
taskInstancesRouterV1.get(
  '/',
  requirePermission(permissions.taskInstances.read),
  handleRoute(instancesController.readTaskInstances),
)
taskInstancesRouterV1.get(
  '/:id',
  requirePermission(permissions.taskInstances.read),
  handleRoute(instancesController.readTaskInstance),
)
taskInstancesRouterV1.patch(
  '/:id',
  requirePermission(permissions.taskInstances.update),
  handleRoute(instancesController.updateTaskInstance),
)
taskInstancesRouterV1.patch(
  '/:id/complete',
  requirePermission(permissions.taskInstances.complete),
  handleRoute(instancesController.completeTaskInstance),
)
taskInstancesRouterV1.patch(
  '/:id/skip',
  requirePermission(permissions.taskInstances.skip),
  handleRoute(instancesController.skipTaskInstance),
)
taskInstancesRouterV1.patch(
  '/:id/reopen',
  requirePermission(permissions.taskInstances.reopen),
  handleRoute(instancesController.reopenTaskInstance),
)
taskInstancesRouterV1.delete(
  '/:id',
  requirePermission(permissions.taskInstances.delete),
  handleRoute(instancesController.deleteTaskInstance),
)
taskInstancesRouterV1.post(
  '/:id/notify',
  requirePermission(permissions.taskInstances.notify),
  handleRoute(instancesController.notifyInstance),
)

// checklist items (nested; params are :instanceId and :itemId)
taskInstancesRouterV1.get(
  '/:instanceId/items',
  requirePermission(permissions.taskInstanceItems.read),
  handleRoute(instanceItemsController.readTaskInstanceItems),
)
taskInstancesRouterV1.patch(
  '/:instanceId/items/:itemId',
  requirePermission(permissions.taskInstanceItems.update),
  handleRoute(instanceItemsController.updateTaskInstanceItemNotes),
)
taskInstancesRouterV1.patch(
  '/:instanceId/items/:itemId/complete',
  requirePermission(permissions.taskInstanceItems.complete),
  handleRoute(instanceItemsController.completeTaskInstanceItem),
)
taskInstancesRouterV1.patch(
  '/:instanceId/items/:itemId/reopen',
  requirePermission(permissions.taskInstanceItems.reopen),
  handleRoute(instanceItemsController.reopenTaskInstanceItem),
)
