import { createApp } from '@/app'
import { env } from '@/config/env'
import { connectDb, disconnectDb } from '@/database/drizzle'
import { onShutdown } from '@/lib/lifecycle'
import { listen } from '@/lib/listen'
import { logger } from '@/lib/logger'

/** using a separate port for the worker API allows us to run it in a separate process, which is useful for scaling and isolation */
/** ideally this would be a scheduled job, but for costs saving reasons we run it in the same container as the main API */
async function main(): Promise<void> {
  await connectDb()

  const app = await createApp(false)
  const server = await listen(app, env.port2)
  logger.info({ port: env.port2, nodeEnv: env.nodeEnv }, 'Worker API listening')

  onShutdown(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((e) => (e ? reject(e) : resolve()))
      server.closeIdleConnections()
    })
    await disconnectDb()
  })
}

main().catch((err) => {
  logger.fatal({ err }, 'Failed to start Worker API')
  process.exit(1)
})
