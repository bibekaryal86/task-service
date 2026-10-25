import type { RequestHandler } from 'express'

import { env } from '@/config/env'
import { ForbiddenError, UnauthorizedError } from '@/errors'
import { type AuthToken, hashToken, validateToken } from '@/lib/auth'

const SUPERUSER_PERMISSION = 'TASKSVC_PERMISSION_SUPERUSER'

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthToken
    }
  }
}

const MAX_ENTRIES = 5000
const cache = new Map<string, { auth: AuthToken; expiresAt: number }>()

function jwtExpMs(token: string): number {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString())
    return typeof payload.exp === 'number' ? payload.exp * 1000 : Infinity
  } catch {
    return Infinity
  }
}

const extractBearer = (header: string | undefined) => header?.match(/^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i)?.[1]

export const requireAuth: RequestHandler = async (req, res, next) => {
  const token = extractBearer(req.headers.authorization)
  if (!token) {
    res.setHeader('WWW-Authenticate', 'Bearer')
    throw new UnauthorizedError('Missing or malformed bearer token')
  }

  const key = hashToken(token)
  const hit = cache.get(key)
  if (hit && Date.now() <= hit.expiresAt) {
    req.auth = hit.auth
    return next()
  }
  cache.delete(key)

  const authToken = await validateToken(token)

  if (cache.size >= MAX_ENTRIES) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
  cache.set(key, { auth: authToken, expiresAt: Math.min(Date.now() + env.auth.cacheTtlMs, jwtExpMs(token)) })

  req.auth = authToken
  next()
}

export const requirePermission =
  (...required: string[]): RequestHandler =>
  (req, _res, next) => {
    const auth = req.auth
    if (!auth) throw new UnauthorizedError('Not authenticated...')

    const has = (p: string) => {
      console.log(p)
      console.log(SUPERUSER_PERMISSION)
      console.log(auth.isSuperUser)
      return auth.isSuperUser || auth.permissions.some((permission) => permission.permissionName === p)
    }

    if (!required.some(has)) throw new ForbiddenError('Insufficient permissions...')
    next()
  }
