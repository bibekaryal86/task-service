import { createApp } from '@/app'
import { config } from '@/config'
import { connectDb, disconnectDb } from '@/database/postgresdb'
import { onShutdown } from '@/lib/lifecycle'
import { logger } from '@/lib/logger'

async function main(): Promise<void> {
  await connectDb()

  const server = createApp().listen(config.port, () => {
    logger.info({ port: config.port, env: config.env }, 'API listening')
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
