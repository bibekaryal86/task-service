import { z } from 'zod'

import { NotificationStatusSchema, NotificationTypeSchema, TaskInstanceStatusSchema } from './enums.ts'

const PG_BIGINT_MAX = 9223372036854775807n
export const PAGE_MIN_DEFAULT = 1
export const PAGE_DEFAULT_LIMIT = 50
export const PAGE_MAX_LIMIT = 250
export const TASK_TITLE_FILTER_MIN = 3
export const TASK_TITLE_FILTER_MAX = 50

export const TaskTitleFilterSchema = z
  .string()
  .min(TASK_TITLE_FILTER_MIN)
  .max(TASK_TITLE_FILTER_MAX)
  .regex(/^[a-zA-Z0-9-]+$/, 'Letters, numbers and hyphens only')
export type TaskTitleFilter = z.infer<typeof TaskTitleFilterSchema>

export const SendTimeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'Invalid time')
  .transform((s) => (s.length === 5 ? `${s}:00` : s))
export type SendTime = z.infer<typeof SendTimeSchema>

export const PaginationQuerySchema = z.object({
  page: z.coerce.number().int().min(PAGE_MIN_DEFAULT).default(PAGE_MIN_DEFAULT),
  limit: z.coerce.number().int().min(PAGE_MIN_DEFAULT).max(PAGE_MAX_LIMIT).default(PAGE_DEFAULT_LIMIT),
})
export type PaginationQuery = z.infer<typeof PaginationQuerySchema>

export const IdStringSchema = z
  .string()
  .refine((s) => /^[1-9]\d{0,18}$/.test(s) && BigInt(s) <= PG_BIGINT_MAX, 'Invalid id')

export const IdParamSchema = z.object({
  id: IdStringSchema.transform((s) => BigInt(s)),
})
export type IdParam = z.infer<typeof IdParamSchema>

export const TaskIdParamSchema = z.object({
  taskId: IdStringSchema.transform((s) => BigInt(s)),
})
export type TaskIdParam = z.infer<typeof TaskIdParamSchema>

export const TaskInstanceIdParamSchema = z.object({
  instanceId: IdStringSchema.transform((s) => BigInt(s)),
})
export type TaskInstanceIdParam = z.infer<typeof TaskInstanceIdParamSchema>

export const TaskItemParamsSchema = z.object({
  taskId: IdStringSchema.transform((s) => BigInt(s)),
  itemId: IdStringSchema.transform((s) => BigInt(s)),
})
export type TaskItemParamsSchema = z.infer<typeof TaskItemParamsSchema>

export const TaskInstanceItemParamsSchema = z.object({
  instanceId: IdStringSchema.transform((s) => BigInt(s)),
  itemId: IdStringSchema.transform((s) => BigInt(s)),
})
export type TaskInstanceItemParamsSchema = z.infer<typeof TaskInstanceItemParamsSchema>

export const NotificationConfigParamsSchema = z.object({
  taskId: IdStringSchema.transform((s) => BigInt(s)),
  configId: IdStringSchema.transform((s) => BigInt(s)),
})
export type NotificationConfigParams = z.infer<typeof NotificationConfigParamsSchema>

export const IncludeHistorySchema = z.object({
  includeHistory: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  historyPage: z.coerce.number().int().min(PAGE_MIN_DEFAULT).default(PAGE_MIN_DEFAULT),
  historyLimit: z.coerce.number().int().min(PAGE_MIN_DEFAULT).max(PAGE_MAX_LIMIT).default(PAGE_DEFAULT_LIMIT),
})
export type IncludeHistory = z.infer<typeof IncludeHistorySchema>

const AssigneeFilterSchema = z.union([IdStringSchema, z.literal('all')])

export const TasksQuerySchema = PaginationQuerySchema.extend({
  assignedTo: AssigneeFilterSchema.optional(),
  active: z.enum(['all', 'active', 'inactive']).optional(),
  recurrence: z.enum(['all', 'once', 'recurring']).optional(),
  title: z.string().optional(),
  taskArea: z
    .union([z.string(), z.array(z.string())])
    .transform((areas) => (Array.isArray(areas) ? areas : [areas]))
    .optional(),
})
export type TasksQuery = z.infer<typeof TasksQuerySchema>

export const TaskQuerySchema = IncludeHistorySchema.extend({
  includeItems: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  includeInstances: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  includeConfigs: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
})
export type TaskQuery = z.infer<typeof TaskQuerySchema>

export const TaskInstanceQuerySchema = IncludeHistorySchema.extend({
  includeItems: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  includePrevInstances: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
})
export type TaskInstanceQuery = z.infer<typeof TaskInstanceQuerySchema>

export const TaskInstancesQuerySchema = PaginationQuerySchema.extend({
  taskId: IdStringSchema.optional(),
  assignedTo: AssigneeFilterSchema.optional(),
  status: TaskInstanceStatusSchema.optional(),
  dueFrom: z.iso.datetime().optional(),
  dueTo: z.iso.datetime().optional(),
})
export type TaskInstancesQuery = z.infer<typeof TaskInstancesQuerySchema>

export const NotificationLogsQuerySchema = PaginationQuerySchema.extend({
  taskId: IdStringSchema.optional(),
  taskInstanceId: IdStringSchema.optional(),
  notificationConfigId: IdStringSchema.optional(),
  recipientMemberId: IdStringSchema.optional(),
  type: NotificationTypeSchema.optional(),
  status: NotificationStatusSchema.optional(),
  sentFrom: z.iso.datetime().optional(),
  sentTo: z.iso.datetime().optional(),
})
export type NotificationLogsQuery = z.infer<typeof NotificationLogsQuerySchema>
