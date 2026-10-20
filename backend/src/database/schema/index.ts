import { sql } from 'drizzle-orm'
import { bigint, varchar, timestamp, check, pgSchema } from 'drizzle-orm/pg-core'
import { customType } from 'drizzle-orm/pg-core'

import { env } from '@/config/env'

const appSchema = pgSchema(env.pg.schema)

const citext = customType<{ data: string }>({
  dataType() {
    return 'citext'
  },
})

export const members = appSchema.table(
  'members',
  {
    id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
    name: varchar('name', { length: 255 }).notNull().unique(),
    email: citext('email').notNull().unique(),
    timezone: varchar('timezone', { length: 100 }).notNull().default('UTC'),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', {
      withTimezone: true,
      mode: 'date',
    })
      .notNull()
      .defaultNow(),
  },
  (table) => [check('chk_members_email_format', sql`${table.email} ~* '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$'`)],
)
