import 'dotenv/config'
import { z } from 'zod'

import { NODE_ENV_PRODUCTION, NODE_ENV_SANDBOX } from '@/config/constants'

const baseSchema = z.object({
  PORT: z.coerce.number().int().positive().default(7401),
  NODE_ENV: z.enum([NODE_ENV_SANDBOX, NODE_ENV_PRODUCTION]).default(NODE_ENV_SANDBOX),
  AUTH_API_BASE_URL: z.url('Must be a valid URL'),
  CORS_ORIGINS: z.string('Must include CORS Origins'),
  CORS_HEADERS: z.string('Must include CORS Headers'),
  CORS_METHODS: z.string('Must include CORS Methods'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  LOG_DIR: z.string().optional().default(''),
  LOG_BODY: z.stringbool().default(false),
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
        const result = productionEnvSchema.safeParse(process.env)

        if (!result.success) {
          console.error('Invalid production environment configuration:')
          console.error(JSON.stringify(z.treeifyError(result.error), null, 2))
          process.exit(1)
        }

        const data = result.data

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
        const result = sandboxEnvSchema.safeParse(process.env)

        if (!result.success) {
          console.error('Invalid sandbox environment configuration:')
          console.error(JSON.stringify(z.treeifyError(result.error), null, 2))
          process.exit(1)
        }

        const data = result.data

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

export const env = {
  ...baseConfig.data,
  ...envSpecificConfig,
}
