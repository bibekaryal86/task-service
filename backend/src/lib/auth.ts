import { createHash } from 'node:crypto'

import { z } from 'zod'

import { env } from '@/config/env'
import { AppError, ForbiddenError, UnauthorizedError } from '@/errors'
import { logger } from '@/lib/logger'

const AuthTokenSchema = z.object({
  platform: z.looseObject({ id: z.number(), platformName: z.string() }),
  profile: z.looseObject({ id: z.number(), email: z.string() }).nullish(),
  roles: z.array(z.looseObject({ id: z.number(), roleName: z.string() })).default([]),
  permissions: z.array(z.looseObject({ id: z.number(), permissionName: z.string() })).default([]),
  isSuperUser: z.boolean().nullish().default(false),
})
export type AuthToken = z.infer<typeof AuthTokenSchema>

const unavailable = () => new AppError(503, 'AUTH_UNAVAILABLE', 'Authentication service unavailable')

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

export async function validateToken(token: string): Promise<AuthToken> {
  const url = `${env.auth.apiBaseUrl}/v1/sso/${env.auth.appId}/validate/token`

  let res: Response
  try {
    res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(3000),
    })
  } catch (err) {
    logger.error({ err }, 'Auth service unreachable...')
    throw unavailable()
  }

  if (res.status === 401) throw new UnauthorizedError('Invalid or expired token...')
  if (res.status === 403) throw new ForbiddenError('Token not valid for this platform...')
  if (!res.ok) {
    logger.error({ status: res.status }, 'Auth service validate error...')
    throw unavailable()
  }

  let body: unknown
  try {
    body = await res.json()
  } catch (err) {
    logger.error({ err }, 'Auth service returned invalid JSON...')
    throw unavailable()
  }

  const parsed = AuthTokenSchema.safeParse(body)
  if (!parsed.success) {
    logger.error({ issues: parsed.error.issues }, 'Unexpected AuthToken shape...')
    throw unavailable()
  }
  return parsed.data
}
