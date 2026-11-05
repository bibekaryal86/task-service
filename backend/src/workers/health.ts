import { createServer, type Server } from 'node:http'

import { isDbReady } from '@/database/drizzle'
import { lastSuccess, type Job } from '@/workers/scheduler'

const MISSED_RUNS_ALLOWED = 3

export function startHealthServer(port: number, jobs: Job[]): Server {
  const startedAt = Date.now()

  const server = createServer((req, res) => {
    void (async () => {
      if (req.method !== 'GET' || req.url?.split('?')[0] !== '/api/tests/ping') {
        res.writeHead(404).end()
        return
      }

      const now = Date.now()
      const jobStatus = jobs.map((job) => {
        const last = lastSuccess.get(job.name)
        const reference = last?.getTime() ?? startedAt // before the first success, measure from startup
        const stale = now - reference > job.intervalMs * MISSED_RUNS_ALLOWED + 60_000
        return {
          name: job.name,
          lastSuccess: last?.toISOString() ?? null,
          ageSeconds: Math.round((now - reference) / 1000),
          healthy: !stale,
        }
      })

      const dbReady = await isDbReady()
      const healthy = dbReady && jobStatus.every((j) => j.healthy)

      res.writeHead(healthy ? 200 : 503, { 'Content-Type': 'application/json' })
      res.end(
        JSON.stringify({
          ping: healthy ? 'successful' : 'degraded',
          isDbReady: dbReady,
          uptime: process.uptime(),
          jobs: jobStatus,
        }),
      )
    })().catch((error) => {
      console.error('Health check failed', error)
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(
        JSON.stringify({
          ping: 'degraded',
          isDbReady: false,
          uptime: process.uptime(),
          jobs: [],
        }),
      )
    })
  })

  server.listen(port)
  return server
}
