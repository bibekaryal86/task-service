# task-service

Fullstack backend/frontend

move request/response types to shared package

Example of using transactions with Drizzle ORM:

import { db } from './drizzle'

await db.transaction(async (tx) => {
await tx
.update(accounts)
.set({ name: 'Updated account' })
.where(eq(accounts.id, accountId))

// Additional queries using `tx` participate in this transaction.
})

await db.transaction(async (tx) => {
const result = await tx.execute(sql`     UPDATE accounts
    SET name = $DIL1
    WHERE id = $DIL2
    RETURNING id, name
  `)

return result.rows
})

Example of raw sql execution with Drizzle ORM:
interface AccountRow {
id: string
name: string
balance: string
}

export async function findAccountsWithRawSql(
minimumBalance: string,
): Promise<AccountRow[]> {
const result = await db.execute<AccountRow>(sql`     SELECT id, name, balance
    FROM accounts
    WHERE balance >= ${minimumBalance}::numeric
    ORDER BY balance DESC
  `)

return result.rows
}

SENDING NOTIFICATIONS:

1. Lookup notification config/task instances

WITH claimed AS (
INSERT INTO notification_logs
(task_id, notification_config_id, task_instance_id,
notification_type, recipient_member_id, status)
SELECT ti.task_id, nc.id, ti.id, 'automatic', ti.assigned_to, 'pending'
FROM task_instances ti
JOIN tasks t ON t.id = ti.task_id AND t.is_active
JOIN notification_configs nc ON nc.task_id = ti.task_id AND nc.is_active
JOIN members m ON m.id = ti.assigned_to
WHERE ti.status = 'pending'
AND (
((ti.due_date AT TIME ZONE m.timezone) - nc.lead_time)::date

- nc.send_time
  ) AT TIME ZONE m.timezone <= now()
  ON CONFLICT (task_instance_id, notification_config_id)
  WHERE notification_type = 'automatic'
  DO NOTHING
  RETURNING id, task_instance_id, recipient_member_id
  )
  SELECT c.id AS log_id, m.email, t.title, ti.due_date
  FROM claimed c
  JOIN task_instances ti ON ti.id = c.task_instance_id
  JOIN tasks t ON t.id = ti.task_id
  JOIN members m ON m.id = c.recipient_member_id;

2. Send notifications to recipients (e.g., via email, push notification, etc.)
3. Send notification and update notification_logs status to 'sent' or 'failed'
   -- success
   UPDATE notification_logs
   SET status = 'sent', sent_at = now(),
   message_details = $2, provider_response = $3
   WHERE id = $1;

-- failure
UPDATE notification_logs
SET status = 'failed', sent_at = now(), error_details = $2
WHERE id = $1;

4. Retry failed notifications:
   WITH retry AS (
   SELECT nl.id
   FROM notification_logs nl
   JOIN task_instances ti ON ti.id = nl.task_instance_id
   WHERE nl.status = 'failed'
   AND nl.attempt_count < 3
   AND nl.sent_at < now() - interval '5 minutes'
   AND ti.status = 'pending' -- don't remind about finished tasks
   ORDER BY nl.id
   LIMIT 50
   FOR UPDATE OF nl SKIP LOCKED
   ),
   claimed AS (
   UPDATE notification_logs nl
   SET status = 'pending', attempt_count = nl.attempt_count + 1
   FROM retry
   WHERE nl.id = retry.id
   RETURNING nl.id, nl.task_instance_id, nl.recipient_member_id
   )
   SELECT c.id AS log_id, m.email, t.title, ti.due_date
   FROM claimed c
   JOIN task_instances ti ON ti.id = c.task_instance_id
   JOIN tasks t ON t.id = ti.task_id
   JOIN members m ON m.id = c.recipient_member_id;
5. This should be step 1 (recover stuck pending rows - adjust interval as needed):
   UPDATE notification_logs
   SET status = 'failed', error_details = 'stuck in pending; worker presumably crashed'
   WHERE status = 'pending'
   AND sent_at < now() - interval '10 minutes';

Worker loop order

1. Recover stuck pending rows (step 5).
2. Claim new due notifications (step 1).
3. Claim retries (step 4).
4. Send each one and record the outcome (step 3).
