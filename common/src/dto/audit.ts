import { z } from 'zod'

import { MemberDtoSchema } from './members'
import { IdStringSchema } from './request'

export const AuditLogDtoSchema = z.object({
  id: IdStringSchema,
  action: z.enum(['INSERT', 'UPDATE', 'DELETE']),
  oldData: z.record(z.string(), z.unknown()).nullable(),
  newData: z.record(z.string(), z.unknown()).nullable(),
  changedAt: z.iso.datetime(),
})
export type AuditLogDto = z.infer<typeof AuditLogDtoSchema>

export const MemberWithHistoryDtoSchema = MemberDtoSchema.extend({
  history: z.array(AuditLogDtoSchema).optional(),
})
