import express, { type Express } from 'express'

import { isDbReady } from '@/database/mongodb'
import { errorHandler } from '@/middleware/errorHandler'
import { notFound } from '@/middleware/notFound'
import { requestId } from '@/middleware/requestId'
import { requestLogger } from '@/middleware/requestLogger'
import { responseBody } from '@/middleware/responseBody'

/** Builds the Express app without starting it, so tests can import it. */
export function createApp(): Express {
  const app = express()

  app.disable('x-powered-by')

  app.use(requestId)
  app.use(express.json({ limit: '1mb' }))
  app.use(responseBody)
  app.use(requestLogger)

  // Healthcheck endpoint
  app.get('/api/tests/ping', (_req, res) => {
    res.json({
      ping: 'successful',
      isDbReady: isDbReady(),
      uptime: process.uptime(),
    })
  })

  // app.use('/api/v1', v1Router)

  app.use(notFound)
  app.use(errorHandler)

  return app
}
