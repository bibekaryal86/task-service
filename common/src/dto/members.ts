import { z } from 'zod'

import { IdStringSchema } from './request'

export const MemberDtoSchema = z.object({
  id: IdStringSchema,
  name: z.string().min(1),
  email: z.email().min(1),
  timezone: z.string().optional().default('UTC'),
  createdAt: z.iso.datetime().optional(),
  updatedAt: z.iso.datetime().optional(),
})

export type MemberDto = z.infer<typeof MemberDtoSchema>

export const MemberRequestSchema = MemberDtoSchema.pick({
  name: true,
  email: true,
  timezone: true,
})

export type MemberCreateRequest = z.infer<typeof MemberRequestSchema>
export type MemberUpdateRequest = z.infer<typeof MemberRequestSchema>
