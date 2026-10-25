import { z } from 'zod'

import { IdStringSchema } from './request'

export const AuditLogDtoSchema = z.object({
  id: IdStringSchema,
  action: z.enum(['INSERT', 'UPDATE', 'DELETE']),
  oldData: z.record(z.string(), z.unknown()).nullable(),
  newData: z.record(z.string(), z.unknown()).nullable(),
  changedAt: z.iso.datetime(),
  changedBy: IdStringSchema.nullable(),
})
export type AuditLogDto = z.infer<typeof AuditLogDtoSchema>
