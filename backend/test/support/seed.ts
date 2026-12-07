import { queryTestDatabase } from './database'

type IdRow = { id: string | number | bigint }

async function insertReturningId(sql: string, params: unknown[] = []): Promise<string> {
  const [row] = await queryTestDatabase<IdRow>(sql, params)
  if (!row) throw new Error('Seed insert returned no row')
  return String(row.id) // bigint columns may come back as number or bigint
}

// The email can be set explicitly, so a test can create the member that matches the stubbed caller
export const seedMember = (n = 1, email = `member${n}@example.test`) =>
  insertReturningId(`INSERT INTO members (name, email, timezone) VALUES ($1, $2, 'UTC') RETURNING id`, [
    `Member ${n}`,
    email,
  ])

export const seedTask = (assignedTo: string, title = 'Task', taskArea: string[] = []) =>
  insertReturningId(
    `INSERT INTO tasks (title, assigned_to, start_date, task_area) VALUES ($1, $2, '2026-01-01T00:00:00Z', $3) RETURNING id`,
    [title.toUpperCase(), assignedTo, taskArea.map((t) => t.toUpperCase())],
  )

export interface TaskSeed {
  assignedTo: string
  title?: string
  recurrence?: number
  startDate?: string
  endDate?: string | null
  isActive?: boolean
}

/** A task with its schedule under the test's control. */
export const seedScheduledTask = (t: TaskSeed) =>
  insertReturningId(
    `INSERT INTO tasks (title, assigned_to, recurrence, start_date, end_date, is_active)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [
      t.title?.toUpperCase() ?? 'Task',
      t.assignedTo,
      t.recurrence ?? 7,
      t.startDate ?? '2026-01-01T00:00:00Z',
      t.endDate ?? null,
      t.isActive ?? true,
    ],
  )

// original_assigned_to is overwritten by the validate trigger; the due date must be inside the task window
export const seedInstance = (taskId: string, assignedTo: string, dueDate = '2026-03-10T09:00:00Z') =>
  insertReturningId(
    `INSERT INTO task_instances (task_id, due_date, original_due_date, assigned_to, original_assigned_to)
     VALUES ($1, $2, $2, $3, $3) RETURNING id`,
    [taskId, dueDate, assignedTo],
  )

// (task_id, lead_time, send_time) is unique, so use a different lead time or send time per config of one task
export const seedConfig = (taskId: string, leadTime = '0 seconds', sendTime = '08:00:00', isActive = true) =>
  insertReturningId(
    `INSERT INTO notification_configs (task_id, lead_time, send_time, is_active)
     VALUES ($1, $2::interval, $3::time, $4) RETURNING id`,
    [taskId, leadTime, sendTime, isActive],
  )

// (task_id, position) is unique per task
export const seedTaskItem = (taskId: string, title: string, position: number) =>
  insertReturningId(`INSERT INTO task_items (task_id, title, position) VALUES ($1, $2, $3) RETURNING id`, [
    taskId,
    title.toUpperCase(),
    position,
  ])

export interface InstanceItemSeed {
  taskId: string
  instanceId: string
  taskItemId: string
  title: string
  position: number
}

// Inserted unticked. A guard trigger refuses unticked items under a completed instance, so seed items first.
export const seedInstanceItem = (i: InstanceItemSeed) =>
  insertReturningId(
    `INSERT INTO task_instance_items (task_id, task_instance_id, task_item_id, title, position)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [i.taskId, i.instanceId, i.taskItemId, i.title, i.position],
  )

export interface LogSeed {
  taskId: string
  instanceId: string
  recipientId: string
  configId?: string | null // required for 'automatic', and unique per (instance, config)
  type?: 'manual' | 'automatic'
  status?: 'pending' | 'sent' | 'failed' | 'cancelled'
  sentAt?: string
  messageDetails?: string | null
  providerResponse?: string | null
  errorDetails?: string | null
  attemptCount?: number
}

export const seedLog = (l: LogSeed) =>
  insertReturningId(
    `INSERT INTO notification_logs
     (notification_config_id, task_id, task_instance_id, notification_type, recipient_member_id,
      sent_at, status, message_details, provider_response, error_details, attempt_count)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
    [
      l.configId ?? null,
      l.taskId,
      l.instanceId,
      l.type ?? 'manual',
      l.recipientId,
      l.sentAt ?? '2026-03-01T08:00:00Z',
      l.status ?? 'sent',
      l.messageDetails ?? null,
      l.providerResponse ?? null,
      l.errorDetails ?? null,
      l.attemptCount ?? 1,
    ],
  )
