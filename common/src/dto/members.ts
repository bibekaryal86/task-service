import { z } from 'zod'

import { AuditLogDtoSchema } from './audit.ts'
import { IdStringSchema } from './request.ts'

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
  timezone: TimezoneSchema,
  createdAt: z.iso.datetime(),
  createdBy: IdStringSchema.nullable().optional(),
  createdByUser: z.string().nullable().default(''),
  updatedAt: z.iso.datetime(),
  updatedBy: IdStringSchema.nullable().optional(),
  updatedByUser: z.string().nullable().default(''),
  history: AuditLogDtoSchema.array().optional().default([]),
})

const memberRequestFields = {
  name: z.string().trim().min(1, 'Name is required'),
  email: z.email(),
  timezone: TimezoneSchema,
}

export const MemberCreateSchema = z
  .object({
    ...memberRequestFields,
  })
  .strict()

export const MemberUpdateSchema = z
  .object(memberRequestFields)
  .partial()
  .strict()
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'At least one field is required')

export type MemberDto = z.infer<typeof MemberDtoSchema>
export type MemberDtoClean = Omit<z.infer<typeof MemberDtoSchema>, 'history'>
export type MemberCreateRequest = z.infer<typeof MemberCreateSchema>
export type MemberUpdateRequest = z.infer<typeof MemberUpdateSchema>
