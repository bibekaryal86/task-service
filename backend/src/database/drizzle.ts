import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'

import { getPoolConfig } from '@/database/postgresdb'
import * as schema from '@/database/schema'

const pool = new Pool(getPoolConfig())
export const db = drizzle(pool, { schema })

export async function connectDb(): Promise<void> {
  await pool.query('SELECT 1')
}

export async function disconnectDb(): Promise<void> {
  await pool.end()
}

export async function isDbReady(): Promise<boolean> {
  await pool.connect()
  return true
}
