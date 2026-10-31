import { z } from 'zod'

import { TaskInstanceStatusSchema } from './enums'

const PG_BIGINT_MAX = 9223372036854775807n

export const PaginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(1000).default(100),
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
  taskInstanceId: IdStringSchema.transform((s) => BigInt(s)),
})
export type TaskInstanceIdParam = z.infer<typeof TaskInstanceIdParamSchema>

export const TaskItemParamsSchema = z.object({
  taskId: IdStringSchema.transform((s) => BigInt(s)),
  itemId: IdStringSchema.transform((s) => BigInt(s)),
})
export type TaskItemParamsSchema = z.infer<typeof TaskItemParamsSchema>

export const TaskInstanceItemParamsSchema = z.object({
  taskInstanceId: IdStringSchema.transform((s) => BigInt(s)),
  itemId: IdStringSchema.transform((s) => BigInt(s)),
})
export type TaskInstanceItemParamsSchema = z.infer<typeof TaskInstanceItemParamsSchema>

export const IncludeHistorySchema = z.object({
  includeHistory: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
})
export type IncludeHistory = z.infer<typeof IncludeHistorySchema>

export const IncludeTaskItemsSchema = z.object({
  includeItems: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
})
export type IncludeTaskItems = z.infer<typeof IncludeTaskItemsSchema>

export const IncludeTaskInstancesSchema = z.object({
  includeInstances: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
})
export type IncludeTaskInstances = z.infer<typeof IncludeTaskInstancesSchema>

export const TaskInstanceQuerySchema = PaginationQuerySchema.extend({
  taskId: IdStringSchema.optional(),
  assignedTo: IdStringSchema.optional(),
  status: TaskInstanceStatusSchema.optional(),
  dueFrom: z.iso.datetime().optional(),
  dueTo: z.iso.datetime().optional(),
})
