import { config } from '@/config/index'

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
