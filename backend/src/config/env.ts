import 'dotenv/config'
import { z } from 'zod'

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(7601),
  NODE_ENV: z.enum(['sandbox', 'production']).default('sandbox'),
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//, 'Must be a MongoDB connection string'),
  AUTH_API_BASE_URL: z.url('Must be a valid URL'),
  CORS_ORIGINS: z.string('Must include CORS Origins'),
  CORS_HEADERS: z.string('Must include CORS Headers'),
  CORS_METHODS: z.string('Must include CORS Methods'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  LOG_DIR: z.string().optional().default(''),
  LOG_BODY: z.stringbool().default(false),
  MIGRATION_API_BASE_URL: z.string().optional().default(''),
  MIGRATION_API_AUTH_USER: z.string().optional().default(''),
  MIGRATION_API_AUTH_PWD: z.string().optional().default(''),
})

const parsed = schema.safeParse(process.env)

if (!parsed.success) {
  console.error('Invalid environment configuration:')
  console.error(JSON.stringify(z.treeifyError(parsed.error), null, 2))
  process.exit(1)
}

export const env = parsed.data
