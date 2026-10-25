import type { RequestHandler } from 'express'

import { env } from '@/config/env'
import { ForbiddenError, UnauthorizedError } from '@/errors'
import { type AuthToken, hashToken, validateToken } from '@/lib/auth'

const SUPERUSER_PERMISSION = 'SUPERUSER'

export interface AuthContext {
  token: AuthToken
  userId: number | null
  email: string | null
  permissionNames: ReadonlySet<string>
  isSuperUser: boolean
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext
    }
  }
}

const MAX_ENTRIES = 5000
const cache = new Map<string, { auth: AuthContext; expiresAt: number }>()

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
  const auth: AuthContext = {
    token: authToken,
    userId: authToken.profile?.id ?? null,
    email: authToken.profile?.email ?? null,
    permissionNames: new Set(authToken.permissions.map((p) => p.permissionName)),
    isSuperUser: authToken.isSuperUser === true,
  }

  if (cache.size >= MAX_ENTRIES) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
  cache.set(key, { auth, expiresAt: Math.min(Date.now() + env.auth.cacheTtlMs, jwtExpMs(token)) })

  req.auth = auth
  next()
}

export const requirePermission =
  (...required: string[]): RequestHandler =>
  (req, _res, next) => {
    const auth = req.auth
    if (!auth) throw new UnauthorizedError('Not authenticated')

    const has = (p: string) => auth.permissionNames.has(p) || (p === SUPERUSER_PERMISSION && auth.isSuperUser)
    if (!required.every(has)) throw new ForbiddenError('Insufficient permissions')
    next()
  }
