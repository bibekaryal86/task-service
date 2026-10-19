import { z } from 'zod'

export const PaginationQuerySchema = z.object({
  page: z.string().optional(),
  limit: z.string().optional(),
})
export type PaginationQuery = z.infer<typeof PaginationQuerySchema>
