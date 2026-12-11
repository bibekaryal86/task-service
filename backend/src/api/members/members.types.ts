import { members } from '@/database/schema'

// DB entities
export type Member = typeof members.$inferSelect
export type MemberCreate = Pick<typeof members.$inferInsert, 'name' | 'email' | 'timezone' | 'notificationEmail'>
export type MemberUpdate = Partial<{
  name: string | undefined
  email: string | undefined
  timezone: string | undefined
  notificationEmail: string | undefined
}>
