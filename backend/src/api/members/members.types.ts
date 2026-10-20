import { members } from '@/database/schema'

// DB entities
export type Member = typeof members.$inferSelect
export type MemberCreate = typeof members.$inferInsert
export type MemberUpdate = Partial<Pick<MemberCreate, 'name' | 'email' | 'timezone'>>
