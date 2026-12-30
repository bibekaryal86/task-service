import 'dotenv/config'
import { z } from 'zod'

import { NODE_ENV_PRODUCTION, NODE_ENV_SANDBOX } from '@/config/constants'

const baseSchema = z.object({
  PORT1: z.coerce.number().int().positive(),
  PORT2: z.coerce.number().int().positive(),
  NODE_ENV: z.enum([NODE_ENV_SANDBOX, NODE_ENV_PRODUCTION]).default(NODE_ENV_SANDBOX),
  AUTH_API_BASE_URL: z.url('Must be a valid URL'),
  VITE_TSKSVC_APPID: z.coerce.number().int().positive(),
  AUTH_CACHE_TTL_MS: z.coerce.number().int().min(0).default(30000),
  AUTHSVC_BASIC_USER: z.string('Must include authsvc user'),
  AUTHSVC_BASIC_PWD: z.string('Must include authsvc password'),
  CORS_ORIGINS: z.string('Must include CORS Origins'),
  CORS_HEADERS: z.string('Must include CORS Headers'),
  CORS_METHODS: z.string('Must include CORS Methods'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  LOG_DIR: z.string().optional().default(''),
  LOG_BODY: z.stringbool().default(false),
  NOTIFICATION_API_URL: z.url('Must be a valid URL'),
  NOTIFICATIONSVCSVC_BASIC_USER: z.string('Must include notificationsvc user'),
  NOTIFICATIONSVCSVC_BASIC_PWD: z.string('Must include notificationsvc password'),
  EMAIL_FROM_NAME: z.string().default('Task Service'),
  NOTIFICATIONS_ENABLED: z.stringbool().default(true),
  USE_DIGEST_NOTIFICATION: z.stringbool().default(false),
  JOBS_BASIC_USER: z.string('Must include jobs user'),
  JOBS_BASIC_PASSWORD: z.string('Must include jobs password'),
  JOBS_HEADER_NAME: z.string('Must include jobs header name'),
  JOBS_HEADER_VALUE: z.string('Must include jobs header value'),
  JOB_ALERT_EMAIL: z.email('Must be a valid email address').default('job-alerts@example.com'), // placeholder
  AUDIT_DATA_TO_KEEP_DAYS: z.coerce.number().int().positive(),
})

const sandboxEnvSchema = z.object({
  PGHOST_SANDBOX: z.string('Must include Postgres Host'),
  PGPORT_SANDBOX: z.coerce.number().int().positive().optional().default(5432),
  PGDATABASE_SANDBOX: z.string('Must include Postgres Database'),
  PGSCHEMA_SANDBOX: z.string('Must include Postgres Schema'),
  PGUSER_SANDBOX: z.string('Must include Postgres User'),
  PGPASSWORD_SANDBOX: z.string('Must include Postgres Password'),
  PGPOOLMAX_SANDBOX: z.coerce.number().int().positive().optional().default(10),
  PGCONNECTIONTIMEOUTMS_SANDBOX: z.coerce.number().int().positive().optional().default(15000),
  PGIDLETIMEOUTMS_SANDBOX: z.coerce.number().int().positive().optional().default(30000),
})

const productionEnvSchema = z.object({
  PGHOST_PROD: z.string('Must include Postgres Host'),
  PGPORT_PROD: z.coerce.number().int().positive().optional().default(5432),
  PGDATABASE_PROD: z.string('Must include Postgres Database'),
  PGSCHEMA_PROD: z.string('Must include Postgres Schema'),
  PGUSER_PROD: z.string('Must include Postgres User'),
  PGPASSWORD_PROD: z.string('Must include Postgres Password'),
  PGPOOLMAX_PROD: z.coerce.number().int().positive().optional().default(10),
  PGCONNECTIONTIMEOUTMS_PROD: z.coerce.number().int().positive().optional().default(15000),
  PGIDLETIMEOUTMS_PROD: z.coerce.number().int().positive().optional().default(30000),
})

const baseConfig = baseSchema.safeParse(process.env)

if (!baseConfig.success) {
  console.error('Invalid base environment configuration:')
  console.error(JSON.stringify(z.treeifyError(baseConfig.error), null, 2))
  process.exit(1)
}

const nodeEnv = baseConfig.data.NODE_ENV

const envSpecificConfig =
  nodeEnv === NODE_ENV_PRODUCTION
    ? (() => {
        const prodEnvConfig = productionEnvSchema.safeParse(process.env)

        if (!prodEnvConfig.success) {
          console.error('Invalid production environment configuration:')
          console.error(JSON.stringify(z.treeifyError(prodEnvConfig.error), null, 2))
          process.exit(1)
        }

        const data = prodEnvConfig.data

        return {
          PGHOST: data.PGHOST_PROD,
          PGPORT: data.PGPORT_PROD,
          PGDATABASE: data.PGDATABASE_PROD,
          PGSCHEMA: data.PGSCHEMA_PROD,
          PGUSER: data.PGUSER_PROD,
          PGPASSWORD: data.PGPASSWORD_PROD,
          PGPOOLMAX: data.PGPOOLMAX_PROD,
          PGCONNECTIONTIMEOUTMS: data.PGCONNECTIONTIMEOUTMS_PROD,
          PGIDLETIMEOUTMS: data.PGIDLETIMEOUTMS_PROD,
        }
      })()
    : (() => {
        const sandboxEnvConfig = sandboxEnvSchema.safeParse(process.env)

        if (!sandboxEnvConfig.success) {
          console.error('Invalid sandbox environment configuration:')
          console.error(JSON.stringify(z.treeifyError(sandboxEnvConfig.error), null, 2))
          process.exit(1)
        }

        const data = sandboxEnvConfig.data

        return {
          PGHOST: data.PGHOST_SANDBOX,
          PGPORT: data.PGPORT_SANDBOX,
          PGDATABASE: data.PGDATABASE_SANDBOX,
          PGSCHEMA: data.PGSCHEMA_SANDBOX,
          PGUSER: data.PGUSER_SANDBOX,
          PGPASSWORD: data.PGPASSWORD_SANDBOX,
          PGPOOLMAX: data.PGPOOLMAX_SANDBOX,
          PGCONNECTIONTIMEOUTMS: data.PGCONNECTIONTIMEOUTMS_SANDBOX,
          PGIDLETIMEOUTMS: data.PGIDLETIMEOUTMS_SANDBOX,
        }
      })()

const config = {
  ...baseConfig.data,
  ...envSpecificConfig,
}

// for GCP nginx port requirement
const runtimePort = process.env.PORT ? z.coerce.number().int().positive().parse(process.env.PORT) : undefined

export const env = Object.freeze({
  port1: runtimePort ?? config.PORT1,
  port2: runtimePort ?? config.PORT2,
  nodeEnv: config.NODE_ENV,
  isSandbox: config.NODE_ENV === NODE_ENV_SANDBOX,
  isProd: config.NODE_ENV === NODE_ENV_PRODUCTION,
  auth: {
    apiBaseUrl: config.AUTH_API_BASE_URL,
    basicUser: config.AUTHSVC_BASIC_USER,
    basicPassword: config.AUTHSVC_BASIC_PWD,
    appId: config.VITE_TSKSVC_APPID,
    cacheTtlMs: config.AUTH_CACHE_TTL_MS,
  },
  cors: {
    origin: config.CORS_ORIGINS.split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    methods: config.CORS_METHODS.split(',')
      .map((m) => m.trim())
      .filter(Boolean),
    allowedHeaders: config.CORS_HEADERS.split(',')
      .map((h) => h.trim())
      .filter(Boolean),
  },
  pg: {
    host: config.PGHOST,
    port: config.PGPORT,
    database: config.PGDATABASE,
    schema: config.PGSCHEMA,
    user: config.PGUSER,
    password: config.PGPASSWORD,
    pool: {
      max: config.PGPOOLMAX,
      connectionTimeoutMillis: config.PGCONNECTIONTIMEOUTMS,
      idleTimeoutMillis: config.PGIDLETIMEOUTMS,
    },
  },
  log: { level: config.LOG_LEVEL, dir: config.LOG_DIR, body: config.LOG_BODY },
  notification: {
    apiUrl: config.NOTIFICATION_API_URL,
    basicUser: config.NOTIFICATIONSVCSVC_BASIC_USER,
    basicPassword: config.NOTIFICATIONSVCSVC_BASIC_PWD,
    emailFromName: config.EMAIL_FROM_NAME,
    enabled: config.NOTIFICATIONS_ENABLED,
    useDigest: config.USE_DIGEST_NOTIFICATION,
  },
  jobs: {
    basicUser: config.JOBS_BASIC_USER,
    basicPassword: config.JOBS_BASIC_PASSWORD,
    headerName: config.JOBS_HEADER_NAME,
    headerValue: config.JOBS_HEADER_VALUE,
    alertEmail: config.JOB_ALERT_EMAIL,
  },
  audit: {
    daysToKeep: config.AUDIT_DATA_TO_KEEP_DAYS,
  },
})
