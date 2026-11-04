import { pool } from '@/database/drizzle'
import { logger } from '@/lib/logger'

export interface Job {
  name: string
  intervalMs: number
  run: () => Promise<Record<string, unknown> | void>
}

export const lastSuccess = new Map<string, Date>() // for a health check

async function runLocked(job: Job): Promise<void> {
  const client = await pool.connect()
  const key = `job:${job.name}`
  try {
    const { rows } = await client.query('SELECT pg_try_advisory_lock(hashtext($1)) AS locked', [key])
    if (!rows[0]?.locked) {
      lastSuccess.set(job.name, new Date())
      logger.debug({ job: job.name }, 'Job already running elsewhere, skipping')
      return
    }
    try {
      const started = Date.now()
      const result = await job.run()
      lastSuccess.set(job.name, new Date())
      logger.info({ job: job.name, ms: Date.now() - started, ...result }, 'Job finished')
    } finally {
      await client.query('SELECT pg_advisory_unlock(hashtext($1))', [key])
    }
  } finally {
    client.release() // a dropped connection also frees the lock
  }
}

export function startJobs(jobs: Job[]) {
  let stopped = false
  const timers = new Set<NodeJS.Timeout>()
  const inFlight = new Set<Promise<void>>()

  const loop = (job: Job) => {
    const p = runLocked(job)
      .catch((err) => logger.error({ err, job: job.name }, 'Job failed'))
      .finally(() => {
        inFlight.delete(p)
        if (stopped) return
        const t = setTimeout(() => {
          timers.delete(t)
          loop(job)
        }, job.intervalMs)
        timers.add(t)
      })
    inFlight.add(p)
  }

  jobs.forEach(loop) // first run immediately

  return {
    async stop() {
      stopped = true
      timers.forEach(clearTimeout)
      await Promise.allSettled([...inFlight])
    },
  }
}
