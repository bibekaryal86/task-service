import type { ErrorRequestHandler, RequestHandler } from 'express'
import mongoose from 'mongoose'
import { ZodError } from 'zod'

import { AppError, BadRequestError, ConflictError, ValidationError } from '@/errors'
import { logger } from '@/lib/logger'
import { failResponse } from '@/lib/requestResponse'

const isDuplicateKeyError = (e: unknown): e is { code: number; keyValue?: unknown } =>
  typeof e === 'object' && e !== null && (e as { code?: unknown }).code === 11000

const isHttpError = (e: unknown): e is { status: number; message: string; expose?: boolean } =>
  typeof e === 'object' &&
  e !== null &&
  typeof (e as { status?: unknown }).status === 'number' &&
  (e as { status: number }).status < 500 &&
  (e as { expose?: unknown }).expose === true

function normalize(err: unknown): AppError {
  if (err instanceof AppError) return err
  if (err instanceof mongoose.Error.ValidationError) {
    return new ValidationError(
      'Validation failed',
      Object.values(err.errors).map((e) => ({ path: e.path, message: e.message })),
    )
  }
  if (err instanceof mongoose.Error.CastError) {
    return new BadRequestError(`Invalid value for "${err.path}"`)
  }
  if (err instanceof ZodError) {
    const errMsg = err.issues.map((i) => `${i.path.join('.')}`).join(', ')
    return new BadRequestError(`Invalid values for "${errMsg}"`)
  }
  if (isDuplicateKeyError(err)) return new ConflictError('Duplicate value', err.keyValue)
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

  if (req.id) res.setHeader('x-request-id', String(req.id))

  const errMsg = appError.statusCode >= 500 ? 'Internal server error' : appError.message

  res.status(appError.statusCode).json(failResponse(errMsg))
}
