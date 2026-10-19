import { createApp } from '@/app'
import { env } from '@/config/env'
import { connectDb, disconnectDb } from '@/database/drizzle'
import { onShutdown } from '@/lib/lifecycle'
import { logger } from '@/lib/logger'

async function main(): Promise<void> {
  await connectDb()

  const server = createApp().listen(env.port, () => {
    logger.info({ port: env.port, nodeEnv: env.nodeEnv }, 'API listening')
  })

  onShutdown(async () => {
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())))
    await disconnectDb()
  })
}

main().catch((err) => {
  logger.fatal({ err }, 'Failed to start API')
  process.exit(1)
})
