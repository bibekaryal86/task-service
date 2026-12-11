import { sql } from 'drizzle-orm'
import {
  bigint,
  boolean,
  check,
  index,
  interval,
  integer,
  jsonb,
  pgEnum,
  pgSchema,
  pgTable,
  text,
  time,
  timestamp,
  unique,
  varchar,
} from 'drizzle-orm/pg-core'
import { customType } from 'drizzle-orm/pg-core'

import { env } from '@/config/env'

const appSchema = pgSchema(env.pg.schema)

const citext = customType<{ data: string }>({
  dataType() {
    return 'citext'
  },
})

export const auditAction = pgEnum('audit_action', ['INSERT', 'UPDATE', 'DELETE'])
export const recurrenceFrequencies = pgEnum('recurrence_frequencies', [
  'once',
  'daily',
  'weekly',
  'biweekly',
  'monthly',
  'quarterly',
  'semiannually',
  'annually',
])
export const taskInstanceStatus = pgEnum('task_instance_status', ['pending', 'completed', 'skipped'])
export const notificationType = pgEnum('notification_type', ['manual', 'automatic'])
export const notificationStatus = pgEnum('notification_status', ['pending', 'sent', 'failed', 'cancelled'])
export const taskPriority = pgEnum('task_priority', ['low', 'medium', 'high', 'urgent'])
export const taskEffort = pgEnum('task_effort', ['small', 'medium', 'large', 'extra_large'])
export const jobStatus = pgEnum('job_status', ['running', 'successful', 'failed'])

// pgTable also works instead of appSchema.table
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
    notificationEmail: citext('notification_email'),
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

export const tasks = appSchema.table(
  'tasks',
  {
    id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
    title: text('title').notNull(),
    description: text('description'),
    recurrence: integer('recurrence').notNull().default(0),
    priority: taskPriority('priority').notNull().default('medium'),
    effort: taskEffort('effort').notNull().default('medium'),
    taskArea: text('task_area')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    assignedTo: bigint('assigned_to', { mode: 'bigint' })
      .notNull()
      .references(() => members.id),
    startDate: timestamp('start_date', { withTimezone: true, mode: 'date' }).notNull(),
    endDate: timestamp('end_date', { withTimezone: true, mode: 'date' }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    createdBy: bigint('created_by', { mode: 'number' }),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedBy: bigint('updated_by', { mode: 'number' }),
  },
  (table) => [
    check('chk_tasks_recurrence', sql`${table.recurrence} BETWEEN 0 AND 365`),
    check('chk_tasks_end_date', sql`${table.endDate} IS NULL OR ${table.endDate} > ${table.startDate}`),
  ],
)

export const taskInstances = appSchema.table(
  'task_instances',
  {
    id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
    taskId: bigint('task_id', { mode: 'bigint' })
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    dueDate: timestamp('due_date', { withTimezone: true, mode: 'date' }).notNull(),
    assignedTo: bigint('assigned_to', { mode: 'bigint' })
      .notNull()
      .references(() => members.id),
    status: taskInstanceStatus('status').notNull().default('pending'),
    notes: text('notes'),
    originalDueDate: timestamp('original_due_date', { withTimezone: true, mode: 'date' }).notNull(),
    originalAssignedTo: bigint('original_assigned_to', { mode: 'bigint' })
      .notNull()
      .references(() => members.id),
    completedBy: bigint('completed_by', { mode: 'bigint' }).references(() => members.id),
    completedAt: timestamp('completed_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    createdBy: bigint('created_by', { mode: 'number' }),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedBy: bigint('updated_by', { mode: 'number' }),
  },
  (table) => [
    check(
      'chk_task_instances_completion',
      sql`${table.status} = 'completed' AND ${table.completedAt} IS NOT NULL AND ${table.completedBy} IS NOT NULL OR ${table.status} != 'completed' AND ${table.completedAt} IS NULL AND ${table.completedBy} IS NULL`,
    ),
    unique('task_instances_task_id_original_due_date_unique').on(table.taskId, table.originalDueDate),
    unique('task_instances_id_task_id_unique').on(table.id, table.taskId),
  ],
)

export const taskItems = appSchema.table(
  'task_items',
  {
    id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
    taskId: bigint('task_id', { mode: 'bigint' })
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description'),
    position: integer('position').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    createdBy: bigint('created_by', { mode: 'number' }),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedBy: bigint('updated_by', { mode: 'number' }),
  },
  (table) => [
    check('chk_task_items_position', sql`${table.position} >= 0`),
    unique('task_items_id_task_id_unique').on(table.id, table.taskId),
    unique('task_items_task_id_position_unique').on(table.taskId, table.position),
  ],
)

export const taskInstanceItems = appSchema.table(
  'task_instance_items',
  {
    id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
    taskId: bigint('task_id', { mode: 'bigint' })
      .notNull()
      .references(() => tasks.id),
    taskInstanceId: bigint('task_instance_id', { mode: 'bigint' })
      .notNull()
      .references(() => taskInstances.id, {
        onDelete: 'cascade',
      }),
    taskItemId: bigint('task_item_id', { mode: 'bigint' })
      .notNull()
      .references(() => taskItems.id),
    title: text('title').notNull(),
    position: integer('position').notNull(),
    isCompleted: boolean('is_completed').notNull().default(false),
    notes: text('notes'),
    completedBy: bigint('completed_by', { mode: 'bigint' }).references(() => members.id),
    completedAt: timestamp('completed_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    createdBy: bigint('created_by', { mode: 'number' }),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedBy: bigint('updated_by', { mode: 'number' }),
  },
  (table) => [
    check(
      'chk_task_instance_items_completion',
      sql`${table.isCompleted} AND ${table.completedAt} IS NOT NULL AND ${table.completedBy} IS NOT NULL OR NOT ${table.isCompleted} AND ${table.completedAt} IS NULL AND ${table.completedBy} IS NULL`,
    ),
    unique('task_instance_items_task_instance_task_item_unique').on(table.taskInstanceId, table.taskItemId),
  ],
)

export const notificationConfigs = appSchema.table(
  'notification_configs',
  {
    id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
    taskId: bigint('task_id', { mode: 'bigint' })
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    leadTime: interval('lead_time')
      .notNull()
      .default(sql`'0 seconds'`),
    sendTime: time('send_time').notNull().default('08:00:00'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    createdBy: bigint('created_by', { mode: 'number' }),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedBy: bigint('updated_by', { mode: 'number' }),
  },
  (table) => [
    check('chk_notification_configs_lead_time', sql`${table.leadTime} >= '0 seconds'`),
    unique('notification_configs_id_task_id_unique').on(table.id, table.taskId),
    unique('notification_configs_task_id_lead_time_send_time_unique').on(table.taskId, table.leadTime, table.sendTime),
  ],
)

export const notificationLogs = appSchema.table(
  'notification_logs',
  {
    id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
    notificationConfigId: bigint('notification_config_id', { mode: 'bigint' }),
    taskId: bigint('task_id', { mode: 'bigint' }).notNull(),
    taskInstanceId: bigint('task_instance_id', { mode: 'bigint' })
      .notNull()
      .references(() => taskInstances.id),
    notificationType: notificationType('notification_type').notNull(),
    recipientMemberId: bigint('recipient_member_id', { mode: 'bigint' })
      .notNull()
      .references(() => members.id),
    sentAt: timestamp('sent_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    status: notificationStatus('status').notNull(),
    messageDetails: text('message_details'),
    providerResponse: text('provider_response'),
    errorDetails: text('error_details'),
    attemptCount: integer('attempt_count').notNull().default(1),
  },
  (table) => [
    check(
      'chk_notification_logs_type',
      sql`${table.notificationType} = 'manual' OR ${table.notificationConfigId} IS NOT NULL`,
    ),
  ],
)

export const jobRun = appSchema.table(
  'job_runs',
  {
    name: text('name').primaryKey(),
    status: jobStatus('status').notNull(),
    nextRunAt: timestamp('next_run_at', { withTimezone: true, mode: 'date' }).notNull(),
    lastStartedAt: timestamp('last_started_at', { withTimezone: true, mode: 'date' }),
    lastFinishedAt: timestamp('last_finished_at', { withTimezone: true, mode: 'date' }),
    lastSuccessAt: timestamp('last_success_at', { withTimezone: true, mode: 'date' }),
    lastDurationMs: integer('last_duration_ms'),
    lastResult: jsonb('last_result'),
    lastError: text('last_error'),
    runCount: bigint('run_count', { mode: 'number' }).notNull().default(0),
    failureCount: bigint('failure_count', { mode: 'number' }).notNull().default(0),
  },
  (table) => [index('idx_job_runs_lookup').on(table.name)],
)
