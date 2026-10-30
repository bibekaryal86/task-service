import { extendZodWithOpenApi, OpenAPIRegistry, OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi'
import {
  AuditLogDtoSchema,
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
} from 'task-service-common'
import { z } from 'zod'

extendZodWithOpenApi(z)

const registry = new OpenAPIRegistry()

registry.registerComponent('securitySchemes', 'bearerAuth', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'JWT',
})

const AuditLog = z.object(AuditLogDtoSchema.shape).openapi('AuditLog')
const Metadata = z.object(ResponseMetadataSchema.shape).openapi('Metadata')

const single = <T extends z.ZodType>(data: T) => z.object({ data, metadata: Metadata })
const singleWithHistory = <T extends z.ZodType, H extends z.ZodType>(data: T, history: H) =>
  z.object({ data, history: z.array(history).optional(), metadata: Metadata })
const list = <T extends z.ZodType>(item: T) => z.object({ data: z.array(item), metadata: Metadata })

const json = (schema: z.ZodType) => ({ 'application/json': { schema } })
const body = (schema: z.ZodType) => ({ content: json(schema), required: true })
const NotFound = { description: 'Not found' }
const BadRequest = { description: 'Validation error' }

const Member = z.object(MemberDtoSchema.shape).openapi('Member')
const Task = z.object(TaskDtoSchema.shape).openapi('Task')
const TaskItem = z.object(TaskDtoSchema.shape).openapi('TaskItem')

registry.registerPath({
  method: 'post',
  path: '/api/v1/members',
  tags: ['Members'],
  request: { body: body(MemberCreateSchema) },
  responses: { 200: { description: 'Created', content: json(single(Member)) }, 400: BadRequest },
})

registry.registerPath({
  method: 'get',
  path: '/api/v1/members',
  tags: ['Members'],
  request: { query: PaginationQuerySchema },
  responses: { 200: { description: 'Paginated members', content: json(list(Member)) } },
})

registry.registerPath({
  method: 'get',
  path: '/api/v1/members/{id}',
  tags: ['Members'],
  request: { params: IdParamSchema, query: IncludeHistorySchema },
  responses: {
    200: { description: 'Member (history if includeHistory=true)', content: json(singleWithHistory(Member, AuditLog)) },
    400: BadRequest,
    404: NotFound,
  },
})

registry.registerPath({
  method: 'patch',
  path: '/api/v1/members/{id}',
  tags: ['Members'],
  request: { params: IdParamSchema, body: body(MemberUpdateSchema) },
  responses: { 200: { description: 'Updated', content: json(single(Member)) }, 400: BadRequest, 404: NotFound },
})

registry.registerPath({
  method: 'delete',
  path: '/api/v1/members/{id}',
  tags: ['Members'],
  request: { params: IdParamSchema },
  responses: { 200: { description: 'Deleted' }, 404: NotFound },
})

registry.registerPath({
  method: 'post',
  path: '/api/v1/tasks',
  tags: ['Tasks'],
  request: { body: body(TaskCreateSchema) },
  responses: { 200: { description: 'Created', content: json(single(Task)) }, 400: BadRequest },
})

registry.registerPath({
  method: 'get',
  path: '/api/v1/tasks',
  tags: ['Tasks'],
  request: { query: PaginationQuerySchema },
  responses: { 200: { description: 'Paginated tasks', content: json(list(Task)) } },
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
      content: json(singleWithHistory(Task, AuditLog)),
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
  responses: { 200: { description: 'Updated', content: json(single(Task)) }, 400: BadRequest, 404: NotFound },
})

registry.registerPath({
  method: 'delete',
  path: '/api/v1/tasks/{id}',
  tags: ['Tasks'],
  request: { params: IdParamSchema },
  responses: { 200: { description: 'Deleted' }, 404: NotFound },
})

registry.registerPath({
  method: 'post',
  path: '/api/v1/tasks/{taskId}/items',
  tags: ['Tasks'],
  request: { body: body(TaskItemCreateSchema) },
  responses: { 200: { description: 'Created', content: json(single(TaskItem)) }, 400: BadRequest },
})

registry.registerPath({
  method: 'get',
  path: '/api/v1/tasks/{taskId}/items',
  tags: ['Tasks'],
  request: {
    params: TaskIdParamSchema,
  },
  responses: {
    200: {
      description: 'Task Items by Task Id',
      content: json(single(TaskItem)),
    },
    400: BadRequest,
    404: NotFound,
  },
})

registry.registerPath({
  method: 'patch',
  path: '/api/v1/tasks/{taskId}/items/{itemId}',
  tags: ['Tasks'],
  request: { params: TaskIdParamSchema, body: body(TaskItemUpdateSchema) },
  responses: { 200: { description: 'Updated', content: json(single(TaskItem)) }, 400: BadRequest, 404: NotFound },
})

registry.registerPath({
  method: 'delete',
  path: '/api/v1/tasks/{taskId}/items/{itemId}',
  tags: ['Tasks'],
  request: { params: TaskIdParamSchema },
  responses: { 200: { description: 'Deleted' }, 404: NotFound },
})

export const openApiDocument = new OpenApiGeneratorV31(registry.definitions).generateDocument({
  openapi: '3.1.0',
  info: { title: 'Task Service API', version: '1.0.0' },
})
