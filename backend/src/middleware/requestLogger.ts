import pinoHttp from 'pino-http'

import { config } from '@/config'
import { logger } from '@/lib/logger'

function xHeadersOnly(headers: Record<string, never>) {
  return Object.fromEntries(Object.entries(headers || {}).filter(([k]) => k.toLowerCase().startsWith('x-')))
}

const MAX_BODY = 2000
function xBodyOnly(obj: unknown) {
  const isLogBody = config.log.body && config.isSandbox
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
