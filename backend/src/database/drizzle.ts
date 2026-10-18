import type { Logger as DrizzleLogger } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'

import { config } from '@/config'
import { getPoolConfig } from '@/config/db'
import * as schema from '@/database/schema'
import { childLogger } from '@/lib/logger'

const log = childLogger('database')

const pool = new Pool(getPoolConfig())

pool.on('error', (err: Error) => {
  // Replace with your existing logger.
  log.error({ err }, 'PostgreSQL idle client error')
})

const drizzleLogger: DrizzleLogger = {
  logQuery(query, params) {
    if (!config.isSandbox) return

    log.debug({ query, params }, 'Drizzle SQL query')
  },
}

export const db = drizzle(pool, {
  schema,
  logger: drizzleLogger,
})

export async function connectDb(): Promise<void> {
  const client = await pool.connect()

  try {
    await client.query('SELECT 1')
  } finally {
    client.release()
  }
}

export async function disconnectDb(): Promise<void> {
  await pool.end()
}

export async function isDbReady(): Promise<boolean> {
  try {
    await pool.query('SELECT 1')
    return true
  } catch {
    return false
  }
}
