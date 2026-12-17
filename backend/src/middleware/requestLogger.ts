import pinoHttp from 'pino-http'

import { env } from '@/config/env'
import { logger } from '@/lib/logger'

const REDACTED_HEADERS = new Set([env.jobs.headerName.toLowerCase()])
function xHeadersOnly(headers: Record<string, never>) {
  return Object.fromEntries(
    Object.entries(headers || {}).filter(([k]) => {
      const key = k.toLowerCase()
      return key.startsWith('x-') && !REDACTED_HEADERS.has(key)
    }),
  )
}

const MAX_BODY = 2000
function xBodyOnly(obj: unknown) {
  const isLogBody = env.log.body && env.isSandbox
  if (!isLogBody) return '[SKIPPED]'
  const str = JSON.stringify(obj)
  return str.length > MAX_BODY ? { _truncated: str.slice(0, MAX_BODY) + '... [TRUNCATED]' } : obj
}

export const requestLogger = pinoHttp({
  logger,
  genReqId: (req) => req.id as string,
  autoLogging: {
    ignore: (req) => req.url === '/health' || req.url === '/ready',
  },

  customLogLevel: (_req, res, err) => {
    if (err || res.statusCode >= 500) return 'error'
    if (res.statusCode >= 400) return 'warn'
    return 'info'
  },

  customProps: () => {
    const { rss, heapTotal, heapUsed, external, arrayBuffers } = process.memoryUsage()
    return {
      memoryUsageMB: Object.fromEntries(
        Object.entries({ rss, heapTotal, heapUsed, external, arrayBuffers }).map(([key, bytes]) => [
          key,
          Number((bytes / 1024 ** 2).toFixed(2)),
        ]),
      ),
    }
  },

  serializers: {
    req: (req) => ({
      id: req.id,
      method: req.method,
      url: req.url,
      query: req.query,
      xHeaders: xHeadersOnly(req.headers),
      xBody: xBodyOnly(req.raw.body || '{}'),
    }),
    res: (res) => ({
      statusCode: res.statusCode,
      xHeaders: xHeadersOnly(res.getHeaders?.() || res.headers || {}),
      xBody: xBodyOnly(res.raw.locals.responseBody || '{}'),
    }),
  },
})
