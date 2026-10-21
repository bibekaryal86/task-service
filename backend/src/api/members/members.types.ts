import { members } from '@/database/schema'

// DB entities
export type Member = typeof members.$inferSelect
export type MemberCreate = typeof members.$inferInsert
export type MemberUpdate = Partial<{
  name: string | undefined
  email: string | undefined
  timezone: string | undefined
}>
