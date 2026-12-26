import { createApp } from '@/app'
import { env } from '@/config/env'
import { connectDb, disconnectDb } from '@/database/drizzle'
import { onShutdown } from '@/lib/lifecycle'
import { listen } from '@/lib/listen'
import { logger } from '@/lib/logger'
import { createJobs } from '@/workers/job.definitions'
import { JobRunner } from '@/workers/job.runner'
import { JobScheduler } from '@/workers/job.scheduler'

/** using a separate port for the worker API allows us to run it in a separate process, which is useful for scaling and isolation */
/** the jobs run on a schedule inside this process, so it must stay up; its API only reports health and job status */
async function main(): Promise<void> {
  await connectDb()

  const app = await createApp(false)
  const server = await listen(app, env.port2)
  logger.info({ port: env.port2, nodeEnv: env.nodeEnv }, 'Worker API listening')

  const scheduler = new JobScheduler(createJobs(), new JobRunner())
  scheduler.start()

  onShutdown(async () => {
    const serverClosed = new Promise<void>((resolve, reject) => {
      server.close((e) => (e ? reject(e) : resolve()))
      server.closeIdleConnections()
    })
    await Promise.all([serverClosed, scheduler.stop()])
    await disconnectDb()
  })
}

main().catch((err) => {
  logger.fatal({ err }, 'Failed to start Worker API')
  process.exit(1)
})
