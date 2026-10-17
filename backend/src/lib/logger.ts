import path from 'node:path'

import pino, { type Logger, type TransportTargetOptions } from 'pino'

import { config } from '@/config'

function buildTransport() {
  const { level: logLevel, dir: logDir } = config.log
  const isSandbox = config.isSandbox
  const targets: TransportTargetOptions[] = []

  if (config.isSandbox) {
    targets.push({
      target: 'pino-pretty',
      level: logLevel,
      options: { colorize: true, translateTime: 'SYS:HH:MM:ss', ignore: 'pid,hostname' },
    })
  } else {
    targets.push({ target: 'pino/file', level: logLevel, options: { destination: 1 } })
  }

  if (isSandbox && logDir) {
    targets.push({
      target: 'pino/file',
      level: logLevel,
      options: { destination: path.join(logDir, 'app.log'), mkdir: true },
    })
    targets.push({
      target: 'pino/file',
      level: 'error',
      options: { destination: path.join(logDir, 'error.log'), mkdir: true },
    })
  }

  return pino.transport({ targets })
}

export const logger: Logger = config.isSandbox
  ? pino({ level: 'silent' })
  : pino(
      {
        level: config.log.level,
        base: { service: 'depssvc' },
        timestamp: pino.stdTimeFunctions.isoTime,
        redact: {
          paths: [
            'req.headers.authorization',
            'req.headers.cookie',
            'res.headers["set-cookie"]',
            // top-level and one-level-nested (wildcards match exactly one level)
            'password',
            'passwordHash',
            'token',
            '*.password',
            '*.passwordHash',
            '*.token',
          ],
          censor: '[REDACTED]',
        },
      },
      buildTransport(),
    )

/** Logger tagged with a component name, e.g. childLogger('users.service'). */
export const childLogger = (name: string): Logger => logger.child({ component: name })
