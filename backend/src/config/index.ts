import { env } from './env'

export const config = Object.freeze({
  port: env.PORT,
  env: env.NODE_ENV,
  isSandbox: env.NODE_ENV === 'sandbox',
  isProd: env.NODE_ENV === 'production',
  authApiBaseUrl: env.AUTH_API_BASE_URL,
  cors: {
    origin: env.CORS_ORIGINS.split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    methods: env.CORS_METHODS.split(',')
      .map((m) => m.trim())
      .filter(Boolean),
    allowedHeaders: env.CORS_HEADERS.split(',')
      .map((h) => h.trim())
      .filter(Boolean),
  },
  pg: {
    host: env.PGHOST,
    port: env.PGPORT,
    database: env.PGDATABASE,
    schema: env.PGSCHEMA,
    user: env.PGUSER,
    password: env.PGPASSWORD,
    pool: {
      max: env.PGPOOLMAX,
      connectionTimeoutMillis: env.PGCONNECTIONTIMEOUTMS,
      idleTimeoutMillis: env.PGIDLETIMEOUTMS,
    },
  },
  log: { level: env.LOG_LEVEL, dir: env.LOG_DIR, body: env.LOG_BODY },
})
