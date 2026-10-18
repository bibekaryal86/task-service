import { pgSchema, uuid, varchar, timestamp } from 'drizzle-orm/pg-core'

import { config } from '@/config'

const appSchema = pgSchema(config.pg.schema)

export const users = appSchema.table('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  createdAt: timestamp('created_at', {
    withTimezone: true,
  })
    .defaultNow()
    .notNull(),
})
