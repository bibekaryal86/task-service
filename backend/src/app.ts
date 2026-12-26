import cors from 'cors'
import express, { type Express } from 'express'

import { env } from '@/config/env'
import { isDbReady } from '@/database/drizzle'
import { mountDocs } from '@/docs'
import { errorHandler } from '@/middleware/errorHandler'
import { notFound } from '@/middleware/notFound'
import { authProxy } from '@/middleware/proxy'
import { requestId } from '@/middleware/requestId'
import { requestLogger } from '@/middleware/requestLogger'
import { responseBody } from '@/middleware/responseBody'
import { requireAuth, requireBasicAuth } from '@/middleware/security'
import { v1Router, workerRouter } from '@/routes'

/** Builds the Express app without starting it, so tests can import it. */
export async function createApp(isServer: boolean): Promise<Express> {
  const app = express()

  app.disable('x-powered-by')

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true)
        if (env.cors.origin.includes(origin)) return callback(null, true)
        return callback(new Error('Not allowed by CORS'))
      },
      credentials: true,
      methods: env.cors.methods,
      allowedHeaders: env.cors.allowedHeaders,
    }),
  )

  app.use(requestId)
  if (isServer) {
    app.use(authProxy)
  }
  app.use(express.json({ limit: '1mb' }))
  app.use(responseBody)
  app.use(requestLogger)

  // Healthcheck endpoint
  if (isServer) {
    app.get('/api/v1/tests/ping', async (_req, res) => {
      res.json({
        ping: 'successful',
        isDbReady: await isDbReady(),
        uptime: process.uptime(),
        isServer: isServer,
      })
    })
  } else {
    // For Google App Engine calls, this to start the instance that app-job.yaml keeps running. The database is connected by then.
    app.get('/_ah/warmup', (_req, res) => {
      res.sendStatus(200)
    })

    app.get('/job/v1/tests/ping', async (_req, res) => {
      res.json({
        ping: 'successful',
        isDbReady: await isDbReady(),
        uptime: process.uptime(),
        isServer: isServer,
      })
    })
  }

  if (isServer) {
    app.use('/api', requireAuth)
    app.use('/api/v1', v1Router)
  } else {
    app.use('/job', requireBasicAuth)
    app.use('/job/v1', workerRouter)
  }

  await mountDocs(app, isServer)
  app.use(notFound)
  app.use(errorHandler)

  return app
}
