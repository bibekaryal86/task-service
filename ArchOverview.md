Architecture overview
Direct answers
Question	Proposed answer
How are tasks created?	One request creates the whole aggregate in one transaction: task, items, notification configs and the first instances.
Instances at the same time?	Yes, for an initial window. A worker keeps extending that window afterwards.
Items at the same time?	Yes, as an optional items: [] array in the task request.
Notification configs at the same time?	Yes, as an optional notificationConfigs: [] array. If omitted, the server applies a default (at due time, 08:00).
Worker to create instances?	Yes, a scheduled “materializer” that runs daily.
Worker to send notifications?	Yes, a dispatcher that runs every minute or so.
1. Task creation (aggregate create)

The request is POST /tasks:

title, description?, recurrence, priority, effort, taskArea
assignedTo?              (default: the caller's member record)
startDate, endDate?
items?:                  [{ title, description? }]            (position = array order)
notificationConfigs?:    [{ leadTime, sendTime }]             (default: one config at due time, 08:00)

The server does the following in one withActor transaction:

Inserts the task.
Inserts the items, with positions taken from array order.
Inserts the notification configs.
Generates instances for the initial horizon and copies the items into each one.

If any step fails, nothing is saved. Clients no longer call separate endpoints for items and configs. Those endpoints stay for later edits.

This needs repositories to accept an optional tx, so several repositories can join one transaction. I flagged this earlier, and it is the first thing to build.

2. Instance generation

Recurrence engine. A pure function takes (startDate, endDate, recurrence, assigneeTimezone, from, to) and returns the occurrence dates. It has no database access, so it is easy to unit test.

Occurrences are computed in the assignee’s timezone, so “9:00 every Monday” stays 9:00 across DST changes.
Monthly, quarterly, semiannual and annual rules clamp to the end of short months (Jan 31 becomes Feb 28).
once produces exactly one occurrence.

Rolling horizon. The materializer keeps instances for the next N days (default 90) for every active task. UNIQUE (task_id, original_due_date) makes it idempotent, so it uses INSERT ... ON CONFLICT DO NOTHING, and running it twice or concurrently is harmless. It also runs once at task creation, so users see instances immediately.

Propagating task edits. Changes only affect pending future instances. Completed and skipped instances are history and are never touched.

Change	Effect
Recurrence, start or end date	Delete future pending instances that no longer fit, then regenerate.
Assignee	Update assigned_to on future pending instances. original_assigned_to stays.
Deactivate	Generation stops. Future pending instances are left alone, or cancelled by a rule you choose.
Item added	Added to future pending instances.
Item retired	Removed from future pending instances only if untouched.

Overdue is derived, not stored. An instance is overdue when it is pending and due_date < now(). Nothing auto-skips.

3. Notification dispatcher

Firing rule. An instance is due for notification at (due_date − lead_time) on its date, at send_time in the recipient’s timezone. The recipient is the instance’s assignee, using the email in members. No authsvc call is needed.

Idempotent send. Each run, per instance and active config that is due and has no log row:

Insert a notification_logs row with status pending. The partial unique index makes this a claim, so two workers can’t both send.
Send the email.
Update the row to sent or failed, and increment attempt_count.

Retries. Failed sends are retried with backoff, up to a limit such as 5 attempts. After that they stay failed, visible in the logs UI.

Cancel on completion. Completing or skipping an instance cancels its pending logs, and no further sends happen for it.

Catch-up window. After downtime, overdue notifications are sent only if they are less than a set age (say 24 hours). Older ones are skipped, so users aren’t flooded.

Manual reminders. POST /task-instances/:id/notify writes a manual log and sends immediately. The schema already supports this.

Email abstraction. An EmailSender interface sits in front of the provider, so SES, SMTP or Resend can be swapped without touching the dispatcher.

4. Worker runtime
   A separate entrypoint (worker.ts) in the same codebase. It runs as its own process, so scaling the API doesn’t duplicate jobs, and API restarts don’t interrupt sends.
   Safe with multiple worker instances. Use pg_try_advisory_lock per job, or FOR UPDATE SKIP LOCKED for claiming rows.
   Scheduler. Start with a simple interval loop plus advisory locks. Two jobs don’t justify new infrastructure. Move to pg-boss (Postgres-backed, no Redis) if you later need per-job retries and queues.
   Actor. Workers write with a system actor, so audit columns show “System”. withActor currently needs a number, so reserve an id such as 0, or make actorId optional for worker paths.
   Observability. Log each job run (counts created, sent, failed), and expose a health check that reports the last successful run time.
5. Fewer clicks for users
   Convenience	Behavior
   Server-resolved identity	completedBy is derived from the caller by matching email to members, so the client never sends it.
   Auto-complete	Ticking the last item completes the instance.
   Complete all	POST /:id/complete with completeAllItems: true ticks every remaining item and completes the instance in one transaction.
   “My tasks”	assignedTo=me resolved on the server. A GET /task-instances/today view returns overdue and due-today.
   Defaults everywhere	Recurrence once, priority and effort medium, default notification config, assignee = caller.
   Edits propagate	Changing the template updates future instances automatically.
   Reschedule or snooze	Change due_date on one instance. original_due_date is kept.
6. Code structure
   src/
      domain/                 # orchestration across modules (transactional)
         task-lifecycle.service.ts     # create aggregate, propagate edits, complete-all
      scheduling/
         recurrence.ts                 # pure date engine
      notifications/
         email-sender.ts               # interface + provider adapter
         dispatcher.ts                 # find due, claim, send, record
      workers/
         worker.ts                     # entrypoint, schedules the jobs
         jobs/generate-instances.ts
         jobs/send-notifications.ts

The existing CRUD services stay as they are. The new domain/ layer calls repositories inside one transaction, instead of services calling each other.

7. Decisions that change the design

I’ll assume these defaults unless you say otherwise:

Fixed schedule. The next occurrence is always on the calendar, regardless of when the previous one was completed. The alternative, “next due N days after completion”, is a different generator.
Horizon of 90 days, extended daily.
Sub-day lead times. For a lead time of 15 minutes or 2 hours, send_time doesn’t make sense, because those are relative to the due time. I’d treat send_time as applying only to lead times of a day or more, and fire shorter ones at due_date − lead_time exactly.
Email only. No in-app or push notifications for now.
No auto-skip of overdue instances.
One assignee per task. Rotation among members is a later feature.
8. Build order
   Add optional tx support to repositories, and write the recurrence engine with tests.
   Build the aggregate task create, with initial instances and the item copy.
   Build the materializer worker, and add propagation on task, item and assignee edits.
   Build the email abstraction and the dispatcher worker.
   Add the convenience layer: auto-complete, complete-all, me filters and the manual notify endpoint.

Tell me which defaults to change. Item 3 (send_time versus sub-day lead times) is the one most likely to need a decision, since it affects both the dispatcher and what the client form shows.