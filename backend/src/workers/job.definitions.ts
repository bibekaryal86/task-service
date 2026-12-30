import type { ScheduledJob } from '@/api/jobs/jobs.types'
import { MembersRepository } from '@/api/members/members.repository'
import { NotificationLogsRepository } from '@/api/notificationLogs/notificationLogs.repository'
import { TasksRepository } from '@/api/tasks/tasks.repository'
import { env } from '@/config/env'
import { AuditLogsRepository } from '@/database/repository/audit'
import { createTaskLifecycle } from '@/domain'
import { DigestDispatcher } from '@/notifications/digest.dispatcher'
import { NotificationDispatchRepository } from '@/notifications/dispatch.repository'
import { NotificationDispatcher } from '@/notifications/dispatcher'
import { createAlertSender, createEmailSender } from '@/notifications/emailSender'
import { JobRunner } from '@/workers/job.runner'
import { cleanupJob } from '@/workers/jobs/cleanup'
import { generateInstancesJob } from '@/workers/jobs/generateInstances'
import { MONITOR_JOB, monitorJobsJob } from '@/workers/jobs/monitorJobs'
import { sendNotificationsJob } from '@/workers/jobs/sendNotifications'

const MIN = 60_000
const HOUR = 60 * MIN

/**
 * The jobs the worker runs, and when (cron expressions are in UTC).
 * Jobs must be idempotent: a failed run is not retried until its next scheduled time, and a run may be taken over.
 * The start minutes are staggered, so the jobs don't normally compete for the single worker instance.
 * minGapMs is slightly shorter than the interval, so a tick that is a few seconds early still runs.
 */
export function createJobs({ enabled, useDigest } = env.notification): ScheduledJob[] {
  const tasksRepo = new TasksRepository()
  const lifecycle = createTaskLifecycle()
  const emailSender = createEmailSender()
  const dispatchRepo = new NotificationDispatchRepository()
  const auditRepo = new AuditLogsRepository()
  const notificationLogsRepo = new NotificationLogsRepository()

  const sendNotifications: ScheduledJob = useDigest
    ? {
        name: 'send-notifications',
        cron: '1-59/15 * * * *',
        minGapMs: 15 * MIN - 10_000,
        maxRuntimeMs: 10 * MIN,
        execute: () => sendNotificationsJob(new DigestDispatcher(new MembersRepository(), dispatchRepo, emailSender)),
      }
    : {
        name: 'send-notifications',
        cron: '2-59/5 * * * *', // every 5 minutes, at :02, :07, ...
        minGapMs: 5 * MIN - 10_000,
        maxRuntimeMs: 10 * MIN,
        execute: () => sendNotificationsJob(new NotificationDispatcher(dispatchRepo, emailSender)),
      }

  const jobs: ScheduledJob[] = [
    ...(enabled ? [sendNotifications] : []),
    {
      name: 'generate-instances',
      cron: '*/5 * * * *',
      minGapMs: 5 * MIN - 10_000,
      maxRuntimeMs: 10 * MIN,
      execute: () => generateInstancesJob(tasksRepo, lifecycle),
    },
    {
      name: 'cleanup',
      cron: '34 3 * * *',
      minGapMs: 23 * HOUR,
      maxRuntimeMs: 10 * MIN,
      execute: () => cleanupJob(auditRepo, notificationLogsRepo, env.audit.daysToKeep),
    },
  ]

  return [
    ...jobs,
    {
      name: MONITOR_JOB,
      cron: '3-59/5 * * * *',
      minGapMs: 5 * MIN - 10_000,
      maxRuntimeMs: 10 * MIN,
      execute: () => monitorJobsJob(new JobRunner(), createAlertSender(), env.jobs.alertEmail, jobs),
    },
  ]
}
