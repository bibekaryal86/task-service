import { TasksRepository } from '@/api/tasks/tasks.repository'
import { connectDb, disconnectDb } from '@/database/drizzle'
import { createTaskLifecycle } from '@/domain'
import { onShutdown } from '@/lib/lifecycle'
import { logger } from '@/lib/logger'
import { generateInstancesJob } from '@/workers/jobs/generateInstances'
import { startJobs } from '@/workers/scheduler'

async function main(): Promise<void> {
  await connectDb()

  const tasksRepo = new TasksRepository()
  const lifecycle = createTaskLifecycle()

  const jobs = startJobs([
    {
      name: 'generate-instances',
      intervalMs: 60 * 60 * 1000, // hourly. Cheap because existing instances are filtered out first
      run: () => generateInstancesJob(tasksRepo, lifecycle),
    },
  ])

  onShutdown(async () => {
    await jobs.stop()
    await disconnectDb()
  })

  logger.info('Worker started')
}

main().catch((err) => {
  logger.fatal({ err }, 'Failed to start worker')
  process.exit(1)
})
