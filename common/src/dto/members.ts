import { z } from 'zod'

export const UserDtoSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  displayName: z.string().min(1),
  createdAt: z.iso.datetime(),
})

export type UserDto = z.infer<typeof UserDtoSchema>

export const CreateUserRequestSchema = UserDtoSchema.pick({
  email: true,
  displayName: true,
})

export type CreateUserRequest = z.infer<typeof CreateUserRequestSchema>
