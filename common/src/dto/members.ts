import { z } from 'zod'

export const MemberDtoSchema = z.object({
  id: z.number().nonnegative(),
  name: z.string().min(1),
  email: z.email().min(1),
  timezone: z.string().optional().default('UTC'),
  createdAt: z.iso.datetime().optional(),
  updatedAt: z.iso.datetime().optional(),
})

export type MemberDto = z.infer<typeof MemberDtoSchema>

export const MemberCreateRequestSchema = MemberDtoSchema.pick({
  name: true,
  email: true,
  timezone: true,
})

export type MemberCreateRequest = z.infer<typeof MemberCreateRequestSchema>
export type MemberUpdateRequest = z.infer<typeof MemberCreateRequestSchema>
