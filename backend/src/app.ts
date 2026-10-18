import cors from 'cors'
import express, { type Express } from 'express'

import { config } from '@/config'
import { isDbReady } from '@/database/drizzle'
import { errorHandler } from '@/middleware/errorHandler'
import { notFound } from '@/middleware/notFound'
import { requestId } from '@/middleware/requestId'
import { requestLogger } from '@/middleware/requestLogger'
import { responseBody } from '@/middleware/responseBody'

/** Builds the Express app without starting it, so tests can import it. */
export function createApp(): Express {
  const app = express()

  app.disable('x-powered-by')

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true)
        if (config.cors.origin.includes(origin)) return callback(null, true)
        return callback(new Error('Not allowed by CORS'))
      },
      credentials: true,
      methods: config.cors.methods,
      allowedHeaders: config.cors.allowedHeaders,
    }),
  )

  app.use(requestId)
  app.use(express.json({ limit: '1mb' }))
  app.use(responseBody)
  app.use(requestLogger)

  // Healthcheck endpoint
  app.get('/api/tests/ping', async (_req, res) => {
    res.json({
      ping: 'successful',
      isDbReady: await isDbReady(),
      uptime: process.uptime(),
    })
  })

  // app.use('/api/v1', v1Router)

  app.use(notFound)
  app.use(errorHandler)

  return app
}
