import { z } from 'zod'

export const MemberDtoSchema = z.object({
  id: z.number(),
  email: z.email(),
  displayName: z.string().min(1),
  createdAt: z.iso.datetime(),
})

export type MemberDto = z.infer<typeof MemberDtoSchema>

export const CreateMemberRequestSchema = MemberDtoSchema.pick({
  email: true,
  displayName: true,
})

export type CreateMemberRequest = z.infer<typeof CreateMemberRequestSchema>
