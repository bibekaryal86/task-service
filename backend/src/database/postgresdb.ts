import { Pool, type PoolClient, type QueryConfigValues, type QueryResult, type QueryResultRow } from 'pg'

import { config } from '@/config'
import { childLogger } from '@/lib/logger'

const log = childLogger('database')

let pool: Pool | undefined
let ready = false
let connecting: Promise<void> | undefined
let disconnecting: Promise<void> | undefined

function getPoolConfig() {
  // const sslValue = process.env.PGSSL?.toLowerCase()
  // if (sslValue !== undefined && sslValue !== 'true' && sslValue !== 'false') {
  //   throw new Error('PGSSL must be "true" or "false"')
  // }
  //const ssl = sslValue === 'true' ? { rejectUnauthorized: true } : undefined

  const poolOptions = {
    max: config.pg.pool.max,
    connectionTimeoutMillis: config.pg.pool.connectionTimeoutMillis,
    idleTimeoutMillis: config.pg.pool.idleTimeoutMillis,
  }

  const host = config.pg.host
  const port = config.pg.port
  const database = config.pg.database
  const schema = config.pg.schema
  const user = config.pg.user
  const password = config.pg.password

  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(schema)) {
    throw new Error('PostgreSQL schema must be a lowercase identifier of at most 63 characters')
  }

  return {
    host,
    port,
    database,
    options: `-c search_path=${schema}`,
    user,
    password,
    ...poolOptions,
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

export async function connectDb(): Promise<void> {
  if (disconnecting) await disconnecting
  if (ready) return
  if (connecting) return connecting

  const currentPool = pool ?? createPool()
  pool = currentPool

  connecting = (async () => {
    const client = await currentPool.connect()
    try {
      const result = await client.query<{ schema: string | null }>('SELECT current_schema() AS schema')
      if (result.rows[0]?.schema !== config.pg.schema) {
        throw new Error(
          `PostgreSQL connected to schema "${result.rows[0]?.schema ?? 'none'}"; expected "${config.pg.schema}"`,
        )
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

export async function disconnectDb(): Promise<void> {
  if (disconnecting) return disconnecting

  disconnecting = (async () => {
    if (connecting) {
      try {
        await connecting
      } catch {
        // The connection attempt logs its own failure; continue closing the pool.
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

export async function withTransaction<T>(callback: (client: PoolClient) => Promise<T>): Promise<T> {
  await connectDb()
  const currentPool = pool
  if (!currentPool) throw new Error('PostgreSQL pool is not available')

  const client = await currentPool.connect()
  try {
    await client.query('BEGIN')
    const result = await callback(client)
    await client.query('COMMIT')
    return result
  } catch (err) {
    try {
      await client.query('ROLLBACK')
    } catch (rollbackErr) {
      log.error({ err: rollbackErr }, 'PostgreSQL transaction rollback failed')
    }
    throw err
  } finally {
    client.release()
  }
}

export const isDbReady = (): boolean => ready
