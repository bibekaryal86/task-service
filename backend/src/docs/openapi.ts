import { extendZodWithOpenApi, OpenAPIRegistry, OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi'
import {
  MemberCreateSchema,
  MemberDtoSchema,
  MemberUpdateSchema,
  PaginationQuerySchema,
  IdParamSchema,
  ResponseMetadataSchema,
  TaskDtoSchema,
  TaskCreateSchema,
  TaskUpdateSchema,
  TaskItemCreateSchema,
  TaskIdParamSchema,
  TaskItemUpdateSchema,
  TaskInstanceIdParamSchema,
  TaskInstanceCreateSchema,
  TaskInstanceDtoSchema,
  TaskInstanceItemDtoSchema,
  TaskInstanceItemParamsSchema,
  TaskInstanceQuerySchema,
  TaskInstanceUpdateSchema,
  TaskQuerySchema,
  TaskInstancesQuerySchema,
  IncludeHistorySchema,
  NotificationLogDtoSchema,
  NotificationLogsQuerySchema,
  NotificationConfigCreateSchema,
  NotificationConfigDtoSchema,
  NotificationConfigParamsSchema,
  NotificationConfigUpdateSchema,
  TaskItemDtoSchema,
  TaskInstanceCompleteSchema,
  TaskInstanceNotesSchema,
  TaskInstanceNotifySchema,
  JobRunOutcomeDtoSchema,
  JobRunStatusDtoSchema,
} from 'task-service-common'
import { z } from 'zod'

import { env } from '@/config/env'

extendZodWithOpenApi(z)

const serverRegistry = new OpenAPIRegistry()
const workerRegistry = new OpenAPIRegistry()

serverRegistry.registerComponent('securitySchemes', 'bearerAuth', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'JWT',
})

workerRegistry.registerComponent('securitySchemes', 'basicAuth', {
  type: 'http',
  scheme: 'basic',
})

workerRegistry.registerComponent('securitySchemes', 'workerHeaderAuth', {
  type: 'apiKey',
  in: 'header',
  name: env.jobs.headerName,
})

const Metadata = z.object(ResponseMetadataSchema.shape).openapi('Metadata')

const apiResponse = <T extends z.ZodType>(item: T) => z.object({ data: z.array(item), metadata: Metadata })
const apiCrudResponse = <T extends z.ZodType>(
  item: T,
  operation: 'insertedRowsCount' | 'updatedRowsCount' | 'deletedRowsCount',
) =>
  z.object({
    data: operation === 'deletedRowsCount' ? z.tuple([]) : z.array(item),
    metadata: Metadata.extend({
      responseCrudInfo: ResponseMetadataSchema.shape.responseCrudInfo.extend({
        [operation]: z.number().int().nonnegative().default(1),
      }),
    }),
  })
const apiErrorResponse = (errMsg: string) =>
  z.object({
    data: z.tuple([]),
    metadata: Metadata.extend({
      responseStatusInfo: ResponseMetadataSchema.shape.responseStatusInfo.extend({
        errMsg: z.string().default(errMsg),
      }),
    }),
  })

const json = (schema: z.ZodType) => ({ 'application/json': { schema } })
const body = (schema: z.ZodType) => ({ content: json(schema), required: true })
const NotFound = { description: 'Not found', content: json(apiErrorResponse('Not found')) }
const BadRequest = { description: 'Validation error', content: json(apiErrorResponse('Validation error')) }
const Unauthorized = { description: 'Authentication required', content: json(apiErrorResponse('Unauthorized')) }
const Forbidden = { description: 'Insufficient permissions', content: json(apiErrorResponse('Forbidden')) }
const Conflict = { description: 'Conflict', content: json(apiErrorResponse('Conflict')) }
const InternalError = {
  description: 'Server error',
  content: json(apiErrorResponse('Internal server error')),
}
const NotImplemented = { description: 'Not implemented', content: json(apiErrorResponse('Not implemented')) }
const Unavailable = {
  description: 'Service temporarily unavailable',
  content: json(apiErrorResponse('Service temporarily unavailable')),
}

const httpErrorResponses = {
  400: BadRequest,
  401: Unauthorized,
  403: Forbidden,
  404: NotFound,
  409: Conflict,
  500: InternalError,
  501: NotImplemented,
  503: Unavailable,
}

const Member = z.object(MemberDtoSchema.shape).openapi('Member')
const Task = z.object(TaskDtoSchema.shape).openapi('Task')
const TaskItem = z.object(TaskItemDtoSchema.shape).openapi('TaskItem')
const TaskInstance = z.object(TaskInstanceDtoSchema.shape).openapi('TaskInstance')
const TaskInstanceItem = z.object(TaskInstanceItemDtoSchema.shape).openapi('TaskInstanceItem')
const NotificationLog = z.object(NotificationLogDtoSchema.shape).openapi('NotificationLog')
const NotificationConfig = z.object(NotificationConfigDtoSchema.shape).openapi('NotificationConfig')
const JobRunOutcome = z.object(JobRunOutcomeDtoSchema.shape).openapi('JobRunOutcome')
const JobRunStatus = z.object(JobRunStatusDtoSchema.shape).openapi('JobRunStatus')

const serverRegisterPath = serverRegistry.registerPath.bind(serverRegistry)
const workerRegisterPath = workerRegistry.registerPath.bind(workerRegistry)

serverRegistry.registerPath = (path) =>
  serverRegisterPath({
    ...path,
    responses: { ...httpErrorResponses, ...path.responses },
  })

workerRegistry.registerPath = (path) =>
  workerRegisterPath({
    ...path,
    responses: { ...httpErrorResponses, ...path.responses },
  })

const PingResponse = z
  .object({
    ping: z.string().default('successful'),
    isDbReady: z.boolean(),
    uptime: z.number(),
    isServer: z.boolean(),
  })
  .openapi('PingResponse')

serverRegistry.registerPath({
  method: 'get',
  path: '/api/tests/ping',
  tags: ['Health'],
  responses: {
    200: { description: 'Health check', content: json(PingResponse) },
    500: InternalError,
  },
})

workerRegistry.registerPath({
  method: 'get',
  path: '/api/tests/ping',
  tags: ['Health'],
  responses: {
    200: { description: 'Health check', content: json(PingResponse) },
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'post',
  path: '/api/v1/members',
  tags: ['Members'],
  request: { body: body(MemberCreateSchema) },
  responses: {
    200: { description: 'Created', content: json(apiCrudResponse(Member, 'insertedRowsCount')) },
    400: BadRequest,
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'get',
  path: '/api/v1/members',
  tags: ['Members'],
  request: { query: PaginationQuerySchema },
  responses: {
    200: { description: 'Paginated members', content: json(apiResponse(Member)) },
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'get',
  path: '/api/v1/members/{id}',
  tags: ['Members'],
  request: { params: IdParamSchema, query: IncludeHistorySchema },
  responses: {
    200: { description: 'Member (history if includeHistory=true)', content: json(apiResponse(Member)) },
    400: BadRequest,
    404: NotFound,
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'patch',
  path: '/api/v1/members/{id}',
  tags: ['Members'],
  request: { params: IdParamSchema, body: body(MemberUpdateSchema) },
  responses: {
    200: { description: 'Updated', content: json(apiCrudResponse(Member, 'updatedRowsCount')) },
    400: BadRequest,
    404: NotFound,
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'delete',
  path: '/api/v1/members/{id}',
  tags: ['Members'],
  request: { params: IdParamSchema },
  responses: {
    200: { description: 'Deleted', content: json(apiCrudResponse(z.unknown(), 'deletedRowsCount')) },
    404: NotFound,
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'post',
  path: '/api/v1/tasks',
  tags: ['Tasks'],
  request: { body: body(TaskCreateSchema) },
  responses: {
    200: { description: 'Created', content: json(apiCrudResponse(Task, 'insertedRowsCount')) },
    400: BadRequest,
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'get',
  path: '/api/v1/tasks',
  tags: ['Tasks'],
  request: { query: PaginationQuerySchema },
  responses: {
    200: { description: 'Paginated tasks', content: json(apiResponse(Task)) },
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'get',
  path: '/api/v1/tasks/{id}',
  tags: ['Tasks'],
  request: {
    params: IdParamSchema,
    query: TaskQuerySchema,
  },
  responses: {
    200: {
      description: 'Task (history if includeHistory=true, taskItems if includeItems=true)',
      content: json(apiResponse(Task)),
    },
    400: BadRequest,
    404: NotFound,
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'patch',
  path: '/api/v1/tasks/{id}',
  tags: ['Tasks'],
  request: { params: IdParamSchema, body: body(TaskUpdateSchema) },
  responses: {
    200: { description: 'Updated', content: json(apiCrudResponse(Task, 'updatedRowsCount')) },
    400: BadRequest,
    404: NotFound,
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'delete',
  path: '/api/v1/tasks/{id}',
  tags: ['Tasks'],
  request: { params: IdParamSchema },
  responses: {
    200: { description: 'Deleted', content: json(apiCrudResponse(z.unknown(), 'deletedRowsCount')) },
    404: NotFound,
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'post',
  path: '/api/v1/tasks/{taskId}/items',
  tags: ['Task Items'],
  request: { body: body(TaskItemCreateSchema) },
  responses: {
    200: { description: 'Created', content: json(apiCrudResponse(TaskItem, 'insertedRowsCount')) },
    400: BadRequest,
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'get',
  path: '/api/v1/tasks/{taskId}/items',
  tags: ['Task Items'],
  request: {
    params: TaskIdParamSchema,
  },
  responses: {
    200: {
      description: 'Task Items by Task Id',
      content: json(apiResponse(TaskItem)),
    },
    400: BadRequest,
    404: NotFound,
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'patch',
  path: '/api/v1/tasks/{taskId}/items/{itemId}',
  tags: ['Task Items'],
  request: { params: TaskIdParamSchema, body: body(TaskItemUpdateSchema) },
  responses: {
    200: { description: 'Updated', content: json(apiCrudResponse(TaskItem, 'updatedRowsCount')) },
    400: BadRequest,
    404: NotFound,
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'delete',
  path: '/api/v1/tasks/{taskId}/items/{itemId}',
  tags: ['Task Items'],
  request: { params: TaskIdParamSchema },
  responses: {
    200: { description: 'Deleted', content: json(apiCrudResponse(z.unknown(), 'deletedRowsCount')) },
    404: NotFound,
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'post',
  path: '/api/v1/tasks/{taskId}/notification-configs',
  tags: ['Notification Configs'],
  request: { params: TaskIdParamSchema, body: body(NotificationConfigCreateSchema) },
  responses: {
    200: { description: 'Created', content: json(apiCrudResponse(NotificationConfig, 'insertedRowsCount')) },
    400: BadRequest,
    404: NotFound,
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'get',
  path: '/api/v1/tasks/{taskId}/notification-configs',
  tags: ['Notification Configs'],
  request: { params: TaskIdParamSchema },
  responses: {
    200: { description: 'Notification configs for task', content: json(apiResponse(NotificationConfig)) },
    400: BadRequest,
    404: NotFound,
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'patch',
  path: '/api/v1/tasks/{taskId}/notification-configs/{configId}',
  tags: ['Notification Configs'],
  request: { params: NotificationConfigParamsSchema, body: body(NotificationConfigUpdateSchema) },
  responses: {
    200: { description: 'Updated', content: json(apiCrudResponse(NotificationConfig, 'updatedRowsCount')) },
    400: BadRequest,
    404: NotFound,
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'delete',
  path: '/api/v1/tasks/{taskId}/notification-configs/{configId}',
  tags: ['Notification Configs'],
  request: { params: NotificationConfigParamsSchema },
  responses: {
    200: { description: 'Deleted', content: json(apiCrudResponse(z.unknown(), 'deletedRowsCount')) },
    404: NotFound,
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'post',
  path: '/api/v1/task-instances',
  tags: ['Task Instances'],
  request: { body: body(TaskInstanceCreateSchema) },
  responses: {
    200: { description: 'Created', content: json(apiCrudResponse(TaskInstance, 'insertedRowsCount')) },
    400: BadRequest,
    404: NotFound,
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'get',
  path: '/api/v1/task-instances',
  tags: ['Task Instances'],
  request: { query: TaskInstancesQuerySchema },
  responses: {
    200: { description: 'Paginated task instances', content: json(apiResponse(TaskInstance)) },
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'get',
  path: '/api/v1/task-instances/{id}',
  tags: ['Task Instances'],
  request: {
    params: IdParamSchema,
    query: TaskInstanceQuerySchema,
  },
  responses: {
    200: {
      description: 'Task instance (history if includeHistory=true, items if includeItems=true)',
      content: json(apiResponse(TaskInstance)),
    },
    400: BadRequest,
    404: NotFound,
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'patch',
  path: '/api/v1/task-instances/{id}',
  tags: ['Task Instances'],
  request: { params: IdParamSchema, body: body(TaskInstanceUpdateSchema) },
  responses: {
    200: { description: 'Updated', content: json(apiCrudResponse(TaskInstance, 'updatedRowsCount')) },
    400: BadRequest,
    404: NotFound,
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'patch',
  path: '/api/v1/task-instances/{id}/complete',
  tags: ['Task Instances'],
  request: { params: IdParamSchema, body: body(TaskInstanceCompleteSchema) },
  responses: {
    200: { description: 'Completed', content: json(apiCrudResponse(TaskInstance, 'updatedRowsCount')) },
    400: BadRequest,
    404: NotFound,
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'patch',
  path: '/api/v1/task-instances/{id}/skip',
  tags: ['Task Instances'],
  request: { params: IdParamSchema },
  responses: {
    200: { description: 'Skipped', content: json(apiCrudResponse(TaskInstance, 'updatedRowsCount')) },
    400: BadRequest,
    404: NotFound,
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'patch',
  path: '/api/v1/task-instances/{id}/reopen',
  tags: ['Task Instances'],
  request: { params: IdParamSchema },
  responses: {
    200: { description: 'Reopened', content: json(apiCrudResponse(TaskInstance, 'updatedRowsCount')) },
    400: BadRequest,
    404: NotFound,
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'delete',
  path: '/api/v1/task-instances/{id}',
  tags: ['Task Instances'],
  request: { params: IdParamSchema },
  responses: {
    200: { description: 'Deleted', content: json(apiCrudResponse(z.unknown(), 'deletedRowsCount')) },
    404: NotFound,
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'post',
  path: '/api/v1/task-instances/{id}/notify',
  tags: ['Task Instances'],
  request: { params: IdParamSchema, body: body(TaskInstanceNotifySchema) },
  responses: {
    200: { description: 'Notify', content: json(apiResponse(TaskInstance)) },
    400: BadRequest,
    404: NotFound,
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'get',
  path: '/api/v1/task-instances/{instanceId}/items',
  tags: ['Task Instance Items'],
  request: { params: TaskInstanceIdParamSchema },
  responses: {
    200: { description: 'Task instance items', content: json(apiResponse(TaskInstanceItem)) },
    400: BadRequest,
    404: NotFound,
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'patch',
  path: '/api/v1/task-instances/{instanceId}/items/{itemId}',
  tags: ['Task Instance Items'],
  request: { params: TaskInstanceItemParamsSchema, body: body(TaskInstanceNotesSchema) },
  responses: {
    200: { description: 'Updated', content: json(apiCrudResponse(TaskInstanceItem, 'updatedRowsCount')) },
    400: BadRequest,
    404: NotFound,
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'patch',
  path: '/api/v1/task-instances/{instanceId}/items/{itemId}/complete',
  tags: ['Task Instance Items'],
  request: { params: TaskInstanceItemParamsSchema, body: body(TaskInstanceCompleteSchema) },
  responses: {
    200: { description: 'Completed', content: json(apiCrudResponse(TaskInstanceItem, 'updatedRowsCount')) },
    400: BadRequest,
    404: NotFound,
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'patch',
  path: '/api/v1/task-instances/{instanceId}/items/{itemId}/reopen',
  tags: ['Task Instance Items'],
  request: { params: TaskInstanceItemParamsSchema },
  responses: {
    200: { description: 'Reopened', content: json(apiCrudResponse(TaskInstanceItem, 'updatedRowsCount')) },
    400: BadRequest,
    404: NotFound,
    500: InternalError,
  },
})

serverRegistry.registerPath({
  method: 'get',
  path: '/api/v1/notification-logs',
  tags: ['Notification Logs'],
  request: { query: NotificationLogsQuerySchema },
  responses: {
    200: { description: 'Notification logs', content: json(apiResponse(NotificationLog)) },
    500: InternalError,
  },
})

workerRegistry.registerPath({
  method: 'get',
  path: '/job/v1/generate-instances',
  security: [{ basicAuth: [], workerHeaderAuth: [] }],
  tags: ['Jobs'],
  responses: {
    200: { description: 'Generate Instances', content: json(apiResponse(JobRunOutcome)) },
    500: InternalError,
  },
})

workerRegistry.registerPath({
  method: 'get',
  path: '/job/v1/send-notifications',
  security: [{ basicAuth: [], workerHeaderAuth: [] }],
  tags: ['Jobs'],
  responses: {
    200: { description: 'Send Notifications', content: json(apiResponse(JobRunOutcome)) },
    500: InternalError,
  },
})

workerRegistry.registerPath({
  method: 'get',
  path: '/job/v1/status',
  security: [{ basicAuth: [], workerHeaderAuth: [] }],
  tags: ['Jobs'],
  responses: {
    200: { description: 'Job Runs', content: json(apiResponse(JobRunStatus)) },
    500: InternalError,
  },
})

workerRegistry.registerPath({
  method: 'get',
  path: '/job/v1/cleanup',
  security: [{ basicAuth: [], workerHeaderAuth: [] }],
  tags: ['Jobs'],
  responses: {
    200: { description: 'Cleanup', content: json(apiCrudResponse(z.unknown(), 'deletedRowsCount')) },
    500: InternalError,
  },
})

export const openApiDocument = (isServer: boolean) => {
  const registryDefinitions = isServer ? serverRegistry.definitions : workerRegistry.definitions
  return new OpenApiGeneratorV31(registryDefinitions).generateDocument({
    openapi: '3.1.0',
    info: { title: `Task Service API ${isServer ? 'Server' : 'Worker'}`, version: '1.0.0' },
  })
}
