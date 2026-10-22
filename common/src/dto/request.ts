import { z } from 'zod'

const PG_BIGINT_MAX = 9223372036854775807n

export const PaginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(1000).default(100),
})
export type PaginationQuery = z.infer<typeof PaginationQuerySchema>

export const IdStringSchema = z
  .string()
  .refine((s) => /^[1-9]\d{0,18}$/.test(s) && BigInt(s) <= PG_BIGINT_MAX, 'Invalid id')

export const ParamIdSchema = z.object({
  id: IdStringSchema.transform((s) => BigInt(s)),
})
export type ParamId = z.infer<typeof ParamIdSchema>

export const IncludeHistorySchema = z.object({
  includeHistory: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
})
export type IncludeHistory = z.infer<typeof IncludeHistorySchema>
