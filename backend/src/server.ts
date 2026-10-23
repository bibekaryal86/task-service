import type { Server } from 'node:http'

import type { Express } from 'express'

import { createApp } from '@/app'
import { env } from '@/config/env'
import { connectDb, disconnectDb } from '@/database/drizzle'
import { onShutdown } from '@/lib/lifecycle'
import { logger } from '@/lib/logger'

function listen(app: Express, port: number): Promise<Server> {
  return new Promise((resolve, reject) => {
    const server = app.listen(port, () => resolve(server))
    server.once('error', reject)
  })
}

async function main(): Promise<void> {
  await connectDb()

  const app = await createApp()
  const server = await listen(app, env.port)
  logger.info({ port: env.port, nodeEnv: env.nodeEnv }, 'API listening')

  onShutdown(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((e) => (e ? reject(e) : resolve()))
      server.closeIdleConnections()
    })
    await disconnectDb()
  })
}

main().catch((err) => {
  logger.fatal({ err }, 'Failed to start API')
  process.exit(1)
})
