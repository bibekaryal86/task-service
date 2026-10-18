import { pgSchema, uuid, varchar, timestamp } from 'drizzle-orm/pg-core'

import { env } from '@/config/env'

const appSchema = pgSchema(env.pg.schema)

export const users = appSchema.table('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  createdAt: timestamp('created_at', {
    withTimezone: true,
  })
    .defaultNow()
    .notNull(),
})
