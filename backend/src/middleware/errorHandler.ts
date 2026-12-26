import type { ErrorRequestHandler, RequestHandler } from 'express'
import { ZodError } from 'zod'

import { AppError, BadRequestError, ConflictError } from '@/errors'
import { logger } from '@/lib/logger'
import { failResponse } from '@/lib/requestResponse'

interface PgErrorLike {
  code: string // SQLSTATE, e.g. '23505'
  severity: string
  constraint?: string
  detail?: string
  column?: string
  table?: string
}

// SQLSTATE codes are 5-char strings. Checking `severity` too avoids matching
// Node system errors like 'EPERM' (also 5 chars).
const isPgError = (e: unknown): e is PgErrorLike =>
  typeof e === 'object' &&
  e !== null &&
  typeof (e as { code?: unknown }).code === 'string' &&
  /^[0-9A-Z]{5}$/.test((e as { code: string }).code) &&
  typeof (e as { severity?: unknown }).severity === 'string'

// Drizzle >= 0.44 wraps driver errors in DrizzleQueryError (original on .cause).
// Walking the cause chain works for both wrapped and unwrapped versions.
function findPgError(err: unknown): PgErrorLike | undefined {
  let current: unknown = err
  for (let depth = 0; depth < 5 && current; depth++) {
    if (isPgError(current)) return current
    current = (current as { cause?: unknown }).cause
  }
  return undefined
}

// detail looks like: 'Key (email)=(a@b.com) already exists.'
// Extract column names only, never the values.
const fieldsFromDetail = (detail?: string): string[] => {
  const match = detail?.match(/^Key \((.+?)\)=/)
  return match ? match[1].split(',').map((s) => s.trim()) : []
}

const isHttpError = (e: unknown): e is { status: number; message: string; expose?: boolean } =>
  typeof e === 'object' &&
  e !== null &&
  typeof (e as { status?: unknown }).status === 'number' &&
  (e as { status: number }).status < 500 &&
  (e as { expose?: unknown }).expose === true

function normalizePgError(pg: PgErrorLike): AppError | undefined {
  switch (pg.code) {
    case '23505': {
      // unique_violation
      const fields = fieldsFromDetail(pg.detail)
      return new ConflictError(fields.length > 0 ? `Duplicate value: ${fields.join(', ')}` : 'Duplicate value', {
        fields,
        constraint: pg.constraint,
      })
    }
    case '23503': // foreign_key_violation (bad parent on insert, or children exist on delete)
      return new ConflictError('Referenced record does not exist or is still in use', {
        constraint: pg.constraint,
      })
    case '23502': // not_null_violation
      return new BadRequestError(`Missing required value for "${pg.column ?? 'unknown'}"`)
    case '23514': // check_violation
      return new BadRequestError(`Value violates constraint "${pg.constraint ?? 'unknown'}"`)
    case '22P02': // invalid_text_representation (e.g. bad bigint/uuid string)
    case '22003': // numeric_value_out_of_range
    case '22001': // string_data_right_truncation
    case '22007': // invalid_datetime_format
    case '22008': // datetime_field_overflow
    case '22023': // invalid_timezone, from trg_members_validate_timezone
      return new BadRequestError('Invalid postgres value...')
    case 'P0001':
      return new BadRequestError('Invalid postgres action...')
    case '40001': // serialization_failure
    case '40P01': // deadlock_detected
      return new AppError(503, 'SERVICE_UNAVAILABLE', 'Temporary conflict, please retry')
  }

  // Whole classes: 08 = connection exception, 53 = insufficient resources
  // (e.g. too many connections), 57 = operator intervention (shutdown, cancel)
  const cls = pg.code.slice(0, 2)
  if (cls === '08' || cls === '53' || cls === '57') {
    return new AppError(503, 'SERVICE_UNAVAILABLE', 'Service temporarily unavailable')
  }

  return undefined
}

function normalize(err: unknown): AppError {
  if (err instanceof AppError) return err

  if (err instanceof ZodError) {
    const errMsg = err.issues.map((i) => i.message).join(', ')
    return new BadRequestError(errMsg)
  }

  const pg = findPgError(err)
  if (pg) {
    logger.warn(
      { code: pg.code, message: (pg as { message?: string }).message, constraint: pg.constraint },
      'DB error mapped',
    )
    const mapped = normalizePgError(pg)
    if (mapped) return mapped
  }

  if (isHttpError(err)) return new AppError(err.status, 'BAD_REQUEST', err.message)

  return new AppError(500, 'INTERNAL_ERROR', 'Internal server error', undefined, false)
}

/** Unknown routes go through the error handler so they also get the envelope. */
export const notFound: RequestHandler = (req, _res, next) => {
  next(new AppError(404, 'NOT_FOUND', `Route ${req.method} ${req.path} not found`))
}

export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  const appError = normalize(err)
  const log = req.log ?? logger

  if (appError.statusCode >= 500) {
    log.error({ err }, 'Unhandled error')
  } else {
    log.warn({ code: appError.code, reason: appError.message, details: appError.details }, 'Request failed')
  }

  if (res.headersSent) {
    next(err)
    return
  }

  const requestId = req.id ? String(req.id) : ''
  const errMsg = appError.statusCode >= 500 ? `${requestId} Internal server error` : `${requestId} ${appError.message}`
  res.status(appError.statusCode).json(failResponse(errMsg))
}
