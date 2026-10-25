import { sql } from 'drizzle-orm'
import { bigint, varchar, timestamp, check, pgSchema, pgEnum, pgTable, jsonb, text } from 'drizzle-orm/pg-core'
import { customType } from 'drizzle-orm/pg-core'

import { env } from '@/config/env'

const appSchema = pgSchema(env.pg.schema)

const citext = customType<{ data: string }>({
  dataType() {
    return 'citext'
  },
})

export const auditAction = pgEnum('audit_action', ['INSERT', 'UPDATE', 'DELETE'])

export const auditLogs = pgTable('audit_logs', {
  id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
  tableName: text('table_name').notNull(),
  recordId: bigint('record_id', { mode: 'bigint' }).notNull(),
  action: auditAction('action').notNull(),
  oldData: jsonb('old_data'),
  newData: jsonb('new_data'),
  changedAt: timestamp('changed_at', { withTimezone: true }).notNull().defaultNow(),
  changedBy: bigint('changed_by', { mode: 'number' }),
})

export type AuditLog = typeof auditLogs.$inferSelect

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
    createdBy: bigint('created_by', { mode: 'number' }),
    updatedAt: timestamp('updated_at', {
      withTimezone: true,
      mode: 'date',
    })
      .notNull()
      .defaultNow(),
    updatedBy: bigint('updated_by', { mode: 'number' }),
  },
  (table) => [check('chk_members_email_format', sql`${table.email} ~* '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$'`)],
)
