import { z } from 'zod'

import { AuditLogDtoSchema } from './audit'
import { IdStringSchema } from './request'

const TimezoneSchema = z
  .string()
  .min(1)
  .refine((tz) => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: tz })
      return true
    } catch {
      return false
    }
  }, 'Invalid timezone')

export const MemberDtoSchema = z.object({
  id: IdStringSchema,
  name: z.string().min(1),
  email: z.email().min(1),
  timezone: TimezoneSchema.optional().default('UTC'),
  createdAt: z.iso.datetime().optional(),
  createdBy: IdStringSchema.nullable().optional(),
  createdByUser: z.string().nullable().default(''),
  updatedAt: z.iso.datetime().optional(),
  updatedBy: IdStringSchema.nullable().optional(),
  updatedByUser: z.string().nullable().default(''),
  history: AuditLogDtoSchema.array().optional().default([]),
})

const memberRequestFields = {
  name: z.string().min(1),
  email: z.email(),
  timezone: TimezoneSchema.optional().default('UTC'),
}

export const MemberCreateSchema = z.object({
  ...memberRequestFields,
  timezone: memberRequestFields.timezone.default('UTC'),
})

export const MemberUpdateSchema = z
  .object(memberRequestFields)
  .partial()
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'At least one field is required')

export type MemberDto = z.infer<typeof MemberDtoSchema>
export type MemberCreateRequest = z.infer<typeof MemberCreateSchema>
export type MemberUpdateRequest = z.infer<typeof MemberUpdateSchema>
