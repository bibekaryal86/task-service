import { z } from 'zod'

import { AuditActionSchema } from './enums.ts'
import { IdStringSchema } from './request.ts'

export const AuditLogDtoSchema = z.object({
  id: IdStringSchema,
  action: AuditActionSchema,
  oldData: z.record(z.string(), z.unknown()).nullable(),
  newData: z.record(z.string(), z.unknown()).nullable(),
  changedAt: z.iso.datetime(),
  changedBy: IdStringSchema.nullable(),
  changedByUser: z.string().nullable().default(''),
})
export type AuditLogDto = z.infer<typeof AuditLogDtoSchema>
