import { extendZodWithOpenApi, OpenAPIRegistry, OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi'
import {
  IncludeHistorySchema,
  MemberCreateSchema,
  MemberDtoSchema,
  MemberUpdateSchema,
  PaginationQuerySchema,
  IdParamSchema,
  ResponseMetadataSchema,
  TaskDtoSchema,
  TaskCreateSchema,
  IncludeTaskItemsSchema,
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
  TasksCompletedBySchema,
  TasksNotesSchema,
} from 'task-service-common'
import { z } from 'zod'

extendZodWithOpenApi(z)

const registry = new OpenAPIRegistry()

registry.registerComponent('securitySchemes', 'bearerAuth', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'JWT',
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

const Member = z.object(MemberDtoSchema.shape).openapi('Member')
const Task = z.object(TaskDtoSchema.shape).openapi('Task')
const TaskItem = z.object(TaskDtoSchema.shape).openapi('TaskItem')
const TaskInstance = z.object(TaskInstanceDtoSchema.shape).openapi('TaskInstance')
const TaskInstanceItem = z.object(TaskInstanceItemDtoSchema.shape).openapi('TaskInstanceItem')

registry.registerPath({
  method: 'post',
  path: '/api/v1/members',
  tags: ['Members'],
  request: { body: body(MemberCreateSchema) },
  responses: {
    200: { description: 'Created', content: json(apiCrudResponse(Member, 'insertedRowsCount')) },
    400: BadRequest,
  },
})

registry.registerPath({
  method: 'get',
  path: '/api/v1/members',
  tags: ['Members'],
  request: { query: PaginationQuerySchema },
  responses: { 200: { description: 'Paginated members', content: json(apiResponse(Member)) } },
})

registry.registerPath({
  method: 'get',
  path: '/api/v1/members/{id}',
  tags: ['Members'],
  request: { params: IdParamSchema, query: IncludeHistorySchema },
  responses: {
    200: { description: 'Member (history if includeHistory=true)', content: json(apiResponse(Member)) },
    400: BadRequest,
    404: NotFound,
  },
})

registry.registerPath({
  method: 'patch',
  path: '/api/v1/members/{id}',
  tags: ['Members'],
  request: { params: IdParamSchema, body: body(MemberUpdateSchema) },
  responses: {
    200: { description: 'Updated', content: json(apiCrudResponse(Member, 'updatedRowsCount')) },
    400: BadRequest,
    404: NotFound,
  },
})

registry.registerPath({
  method: 'delete',
  path: '/api/v1/members/{id}',
  tags: ['Members'],
  request: { params: IdParamSchema },
  responses: {
    200: { description: 'Deleted', content: json(apiCrudResponse(z.unknown(), 'deletedRowsCount')) },
    404: NotFound,
  },
})

registry.registerPath({
  method: 'post',
  path: '/api/v1/tasks',
  tags: ['Tasks'],
  request: { body: body(TaskCreateSchema) },
  responses: {
    200: { description: 'Created', content: json(apiCrudResponse(Task, 'insertedRowsCount')) },
    400: BadRequest,
  },
})

registry.registerPath({
  method: 'get',
  path: '/api/v1/tasks',
  tags: ['Tasks'],
  request: { query: PaginationQuerySchema },
  responses: { 200: { description: 'Paginated tasks', content: json(apiResponse(Task)) } },
})

registry.registerPath({
  method: 'get',
  path: '/api/v1/tasks/{id}',
  tags: ['Tasks'],
  request: {
    params: IdParamSchema,
    query: z.object({ ...IncludeHistorySchema.shape, ...IncludeTaskItemsSchema.shape }),
  },
  responses: {
    200: {
      description: 'Task (history if includeHistory=true, taskItems if includeItems=true)',
      content: json(apiResponse(Task)),
    },
    400: BadRequest,
    404: NotFound,
  },
})

registry.registerPath({
  method: 'patch',
  path: '/api/v1/tasks/{id}',
  tags: ['Tasks'],
  request: { params: IdParamSchema, body: body(TaskUpdateSchema) },
  responses: {
    200: { description: 'Updated', content: json(apiCrudResponse(Task, 'updatedRowsCount')) },
    400: BadRequest,
    404: NotFound,
  },
})

registry.registerPath({
  method: 'delete',
  path: '/api/v1/tasks/{id}',
  tags: ['Tasks'],
  request: { params: IdParamSchema },
  responses: {
    200: { description: 'Deleted', content: json(apiCrudResponse(z.unknown(), 'deletedRowsCount')) },
    404: NotFound,
  },
})

registry.registerPath({
  method: 'post',
  path: '/api/v1/tasks/{taskId}/items',
  tags: ['Task Items'],
  request: { body: body(TaskItemCreateSchema) },
  responses: {
    200: { description: 'Created', content: json(apiCrudResponse(TaskItem, 'insertedRowsCount')) },
    400: BadRequest,
  },
})

registry.registerPath({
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
  },
})

registry.registerPath({
  method: 'patch',
  path: '/api/v1/tasks/{taskId}/items/{itemId}',
  tags: ['Task Items'],
  request: { params: TaskIdParamSchema, body: body(TaskItemUpdateSchema) },
  responses: {
    200: { description: 'Updated', content: json(apiCrudResponse(TaskItem, 'updatedRowsCount')) },
    400: BadRequest,
    404: NotFound,
  },
})

registry.registerPath({
  method: 'delete',
  path: '/api/v1/tasks/{taskId}/items/{itemId}',
  tags: ['Task Items'],
  request: { params: TaskIdParamSchema },
  responses: {
    200: { description: 'Deleted', content: json(apiCrudResponse(z.unknown(), 'deletedRowsCount')) },
    404: NotFound,
  },
})

registry.registerPath({
  method: 'post',
  path: '/api/v1/taskInstances',
  tags: ['Task Instances'],
  request: { body: body(TaskInstanceCreateSchema) },
  responses: {
    200: { description: 'Created', content: json(apiCrudResponse(TaskInstance, 'insertedRowsCount')) },
    400: BadRequest,
    404: NotFound,
  },
})

registry.registerPath({
  method: 'get',
  path: '/api/v1/taskInstances',
  tags: ['Task Instances'],
  request: { query: TaskInstanceQuerySchema },
  responses: { 200: { description: 'Paginated task instances', content: json(apiResponse(TaskInstance)) } },
})

registry.registerPath({
  method: 'get',
  path: '/api/v1/taskInstances/{id}',
  tags: ['Task Instances'],
  request: {
    params: IdParamSchema,
    query: z.object({ ...IncludeTaskItemsSchema.shape, ...IncludeHistorySchema.shape }),
  },
  responses: {
    200: {
      description: 'Task instance (history if includeHistory=true, items if includeItems=true)',
      content: json(apiResponse(TaskInstance)),
    },
    400: BadRequest,
    404: NotFound,
  },
})

registry.registerPath({
  method: 'patch',
  path: '/api/v1/taskInstances/{id}',
  tags: ['Task Instances'],
  request: { params: IdParamSchema, body: body(TaskInstanceUpdateSchema) },
  responses: {
    200: { description: 'Updated', content: json(apiCrudResponse(TaskInstance, 'updatedRowsCount')) },
    400: BadRequest,
    404: NotFound,
  },
})

registry.registerPath({
  method: 'delete',
  path: '/api/v1/taskInstances/{id}',
  tags: ['Task Instances'],
  request: { params: IdParamSchema },
  responses: {
    200: { description: 'Deleted', content: json(apiCrudResponse(z.unknown(), 'deletedRowsCount')) },
    404: NotFound,
  },
})

registry.registerPath({
  method: 'post',
  path: '/api/v1/taskInstances/{id}/complete',
  tags: ['Task Instances'],
  request: { params: IdParamSchema, body: body(TasksCompletedBySchema) },
  responses: {
    200: { description: 'Completed', content: json(apiCrudResponse(TaskInstance, 'updatedRowsCount')) },
    400: BadRequest,
    404: NotFound,
  },
})

registry.registerPath({
  method: 'post',
  path: '/api/v1/taskInstances/{id}/skip',
  tags: ['Task Instances'],
  request: { params: IdParamSchema },
  responses: {
    200: { description: 'Skipped', content: json(apiCrudResponse(TaskInstance, 'updatedRowsCount')) },
    404: NotFound,
  },
})

registry.registerPath({
  method: 'post',
  path: '/api/v1/taskInstances/{id}/reopen',
  tags: ['Task Instances'],
  request: { params: IdParamSchema },
  responses: {
    200: { description: 'Reopened', content: json(apiCrudResponse(TaskInstance, 'updatedRowsCount')) },
    404: NotFound,
  },
})

registry.registerPath({
  method: 'get',
  path: '/api/v1/taskInstances/{taskInstanceId}/items',
  tags: ['Task Instance Items'],
  request: { params: TaskInstanceIdParamSchema },
  responses: {
    200: { description: 'Task instance items', content: json(apiResponse(TaskInstanceItem)) },
    400: BadRequest,
    404: NotFound,
  },
})

registry.registerPath({
  method: 'patch',
  path: '/api/v1/taskInstances/{taskInstanceId}/items/{itemId}',
  tags: ['Task Instance Items'],
  request: { params: TaskInstanceItemParamsSchema, body: body(TasksNotesSchema) },
  responses: {
    200: { description: 'Updated', content: json(apiCrudResponse(TaskInstanceItem, 'updatedRowsCount')) },
    400: BadRequest,
    404: NotFound,
  },
})

registry.registerPath({
  method: 'post',
  path: '/api/v1/taskInstances/{taskInstanceId}/items/{itemId}/complete',
  tags: ['Task Instance Items'],
  request: { params: TaskInstanceItemParamsSchema, body: body(TasksCompletedBySchema) },
  responses: {
    200: { description: 'Completed', content: json(apiCrudResponse(TaskInstanceItem, 'updatedRowsCount')) },
    400: BadRequest,
    404: NotFound,
  },
})

registry.registerPath({
  method: 'post',
  path: '/api/v1/taskInstances/{taskInstanceId}/items/{itemId}/reopen',
  tags: ['Task Instance Items'],
  request: { params: TaskInstanceItemParamsSchema },
  responses: {
    200: { description: 'Reopened', content: json(apiCrudResponse(TaskInstanceItem, 'updatedRowsCount')) },
    400: BadRequest,
    404: NotFound,
  },
})

export const openApiDocument = new OpenApiGeneratorV31(registry.definitions).generateDocument({
  openapi: '3.1.0',
  info: { title: 'Task Service API', version: '1.0.0' },
})
