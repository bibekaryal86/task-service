import { Router } from 'express'

import { TaskItemsController } from '@/api/tasks/taskItems.controller'
import { TaskItemsRepository } from '@/api/tasks/taskItems.repository'
import { TaskItemsService } from '@/api/tasks/taskItems.service'
import { TasksController } from '@/api/tasks/tasks.controller'
import { TasksRepository } from '@/api/tasks/tasks.repository'
import { TasksService } from '@/api/tasks/tasks.service'
import { AuditLogsRepository } from '@/database/repository/audit'
import { handleRoute } from '@/lib/requestResponse'
import { requirePermission } from '@/middleware/security'

const tasksRepository = new TasksRepository()
const taskItemsRepository = new TaskItemsRepository()
const auditLogRepository = new AuditLogsRepository()
const taskItemsService = new TaskItemsService(taskItemsRepository, tasksRepository)
const tasksService = new TasksService(tasksRepository, auditLogRepository, taskItemsService)
const tasksController = new TasksController(tasksService)
const taskItemsController = new TaskItemsController(taskItemsService)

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
