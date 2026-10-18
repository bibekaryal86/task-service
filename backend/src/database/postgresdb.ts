import { Pool, type PoolClient, type QueryResult, type QueryResultRow, type QueryConfigValues } from 'pg'

import { config } from '@/config'
import { childLogger } from '@/lib/logger'

const log = childLogger('database')

let pool: Pool | undefined
let ready = false
let connecting: Promise<void> | undefined
let disconnecting: Promise<void> | undefined
let closed = false

export function getPoolConfig() {
  // const sslValue = process.env.PGSSL?.toLowerCase()
  // if (sslValue !== undefined && sslValue !== 'true' && sslValue !== 'false') {
  //   throw new Error('PGSSL must be "true" or "false"')
  // }
  //const ssl = sslValue === 'true' ? { rejectUnauthorized: true } : undefined
  // SSL = true requires a valid CA certificate, which is not used in this application

  const {
    host,
    port,
    database,
    schema,
    user,
    password,
    pool: { max, connectionTimeoutMillis, idleTimeoutMillis },
  } = config.pg

  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(schema)) {
    throw new Error('PostgreSQL schema must be a lowercase identifier of at most 63 characters')
  }

  return {
    host,
    port,
    database,
    user,
    password,
    options: `-c search_path=${schema}`,
    max,
    connectionTimeoutMillis,
    idleTimeoutMillis,
  }
}

function createPool(): Pool {
  const newPool = new Pool(getPoolConfig())

  newPool.on('error', (err) => {
    ready = false
    log.error({ err }, 'PostgreSQL idle client error')
  })

  return newPool
}

/**
 * @deprecated Use `drizzle.ts` instead.
 */
export async function connectDb(): Promise<void> {
  if (disconnecting) await disconnecting

  if (closed) {
    throw new Error('PostgreSQL pool has been closed')
  }

  if (ready) return
  if (connecting) return connecting

  const currentPool = pool ?? createPool()
  pool = currentPool

  connecting = (async () => {
    const client = await currentPool.connect()

    try {
      const result = await client.query<{
        schema: string | null
      }>('SELECT current_schema() AS schema')

      const actualSchema = result.rows[0]?.schema

      if (actualSchema !== config.pg.schema) {
        throw new Error(`PostgreSQL connected to schema "${actualSchema ?? 'none'}"; expected "${config.pg.schema}"`)
      }

      ready = true

      log.info({ schema: config.pg.schema }, 'PostgreSQL connected')
    } finally {
      client.release()
    }
  })()
    .catch(async (err: unknown) => {
      log.error({ err }, 'PostgreSQL initial connection failed')
      if (pool === currentPool) {
        pool = undefined
        ready = false
        try {
          await currentPool.end()
        } catch (closeErr) {
          log.error({ err: closeErr }, 'PostgreSQL pool cleanup failed')
        }
      }
      throw err
    })
    .finally(() => {
      connecting = undefined
    })

  return connecting
}

/**
 * @deprecated Use `drizzle.ts` instead.
 */
export async function disconnectDb(): Promise<void> {
  if (disconnecting) return disconnecting

  // Shutdown is terminal for this application instance.
  closed = true

  disconnecting = (async () => {
    if (connecting) {
      try {
        await connecting
      } catch {
        // The connection attempt logs its own failure.
        // Continue closing the pool.
      }
    }

    const currentPool = pool
    pool = undefined
    ready = false

    if (currentPool) {
      await currentPool.end()
      log.info('PostgreSQL disconnected')
    }
  })().finally(() => {
    disconnecting = undefined
  })

  return disconnecting
}

/**
 * Execute a parameterized native PostgreSQL query.
 */
/**
 * @deprecated Use `drizzle.ts` instead.
 */
export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  values: QueryConfigValues<never[]> = [],
): Promise<QueryResult<T>> {
  await connectDb()
  const currentPool = pool
  if (!currentPool) throw new Error('PostgreSQL pool is not available')

  try {
    const result = await currentPool.query<T>(text, values)
    ready = true
    return result
  } catch (err) {
    log.error({ err }, 'PostgreSQL query failed')
    throw err
  }
}

/**
 * Execute a transaction using a single PoolClient.
 */
/**
 * @deprecated Use `drizzle.ts` instead.
 */
export async function withTransaction<T>(callback: (client: PoolClient) => Promise<T>): Promise<T> {
  await connectDb()

  const currentPool = pool
  if (!currentPool) throw new Error('PostgreSQL pool is not available')

  const client = await currentPool.connect()
  let transactionStarted = false

  try {
    await client.query('BEGIN')
    transactionStarted = true
    const result = await callback(client)
    await client.query('COMMIT')
    transactionStarted = false
    return result
  } catch (err) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK')
      } catch (rollbackErr) {
        log.error({ err: rollbackErr }, 'PostgreSQL transaction rollback failed')
      }
    }
    throw err
  } finally {
    client.release()
  }
}

/**
 * @deprecated Use `drizzle.ts` instead.
 */
export const isDbReady = (): boolean => ready
