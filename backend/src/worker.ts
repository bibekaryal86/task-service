import { TasksRepository } from '@/api/tasks/tasks.repository'
import { env } from '@/config/env'
import { connectDb, disconnectDb } from '@/database/drizzle'
import { createTaskLifecycle } from '@/domain'
import { onShutdown } from '@/lib/lifecycle'
import { logger } from '@/lib/logger'
import { NotificationDispatchRepository } from '@/notifications/dispatch.repository'
import { NotificationDispatcher } from '@/notifications/dispatcher'
import { createEmailSender } from '@/notifications/emailSender'
import { startHealthServer } from '@/workers/health'
import { generateInstancesJob } from '@/workers/jobs/generateInstances'
import { sendNotificationsJob } from '@/workers/jobs/sendNotifications'
import { type Job, startJobs } from '@/workers/scheduler'

async function main(): Promise<void> {
  await connectDb()

  const tasksRepo = new TasksRepository()
  const lifecycle = createTaskLifecycle()
  const dispatcher = new NotificationDispatcher(new NotificationDispatchRepository(), createEmailSender())

  const jobList: Job[] = [
    { name: 'generate-instances', intervalMs: 60 * 60 * 1000, run: () => generateInstancesJob(tasksRepo, lifecycle) },
    { name: 'send-notifications', intervalMs: 60_000, run: () => sendNotificationsJob(dispatcher) },
  ]

  const jobs = startJobs(jobList)
  const health = startHealthServer(env.port2, jobList)

  onShutdown(async () => {
    await jobs.stop()
    await new Promise<void>((resolve) => health.close(() => resolve()))
    await disconnectDb()
  })

  logger.info('Worker started...')
}

main().catch((err) => {
  logger.fatal({ err }, 'Failed to start worker')
  process.exit(1)
})
