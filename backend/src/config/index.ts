import { env } from './env'

export const config = Object.freeze({
  port: env.PORT,
  env: env.NODE_ENV,
  isSandbox: env.NODE_ENV === 'sandbox',
  isProd: env.NODE_ENV === 'production',
  mongo: { uri: env.MONGODB_URI },
  authApiBaseUrl: env.AUTH_API_BASE_URL,
  corsOrigins: env.CORS_ORIGINS,
  corsHeaders: env.CORS_HEADERS,
  corsMethods: env.CORS_METHODS,
  log: { level: env.LOG_LEVEL, dir: env.LOG_DIR, body: env.LOG_BODY },
  migration: {
    baseUrl: env.MIGRATION_API_BASE_URL,
    authUser: env.MIGRATION_API_AUTH_USER,
    authPwd: env.MIGRATION_API_AUTH_PWD,
  },
})
