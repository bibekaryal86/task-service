import { createHash } from 'node:crypto'

import { z } from 'zod'

import { env } from '@/config/env'
import { AppError, ForbiddenError, UnauthorizedError } from '@/errors'
import { logger } from '@/lib/logger'
import { createAxiosClient, ExternalApiError } from '@/utils/axios'

const AuthTokenSchema = z.object({
  platform: z.looseObject({ id: z.number(), platformName: z.string() }),
  profile: z.looseObject({ id: z.number(), email: z.string() }),
  roles: z.array(z.looseObject({ id: z.number(), roleName: z.string() })).default([]),
  permissions: z.array(z.looseObject({ id: z.number(), permissionName: z.string() })).default([]),
  isSuperUser: z.boolean().nullish().default(false),
})
export type AuthToken = z.infer<typeof AuthTokenSchema>

const ProfileListSchema = z.object({
  profiles: z.array(
    z.looseObject({
      id: z.number(),
      firstName: z.string().nullish(),
      lastName: z.string().nullish(),
      email: z.string(),
    }),
  ),
})
export type ProfileList = z.infer<typeof ProfileListSchema>

const unavailable = () => new AppError(503, 'AUTH_UNAVAILABLE', 'Authentication service unavailable')

const authApi = createAxiosClient({
  baseURL: env.auth.apiBaseUrl,
  serviceName: 'authsvc',
  timeoutMs: 3000,
})

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

export async function validateToken(token: string): Promise<AuthToken> {
  let body: unknown
  try {
    body = await authApi.get<unknown>(`/v1/sso/${env.auth.appId}/validate/token`, {
      headers: { Authorization: `Bearer ${token}` },
    })
  } catch (err) {
    if (err instanceof ExternalApiError && err.status === 401) {
      throw new UnauthorizedError('Invalid or expired token...')
    }
    if (err instanceof ExternalApiError && err.status === 403) {
      throw new ForbiddenError('Token not valid for this platform...')
    }
    if (err instanceof ExternalApiError && err.status !== undefined) {
      logger.error({ status: err.status }, 'Auth service validate error...')
      throw unavailable()
    }
    logger.error({ err }, 'Auth service unreachable...')
    throw unavailable()
  }

  const parsed = AuthTokenSchema.safeParse(body)
  if (!parsed.success) {
    logger.error({ issues: parsed.error.issues }, 'Unexpected AuthToken shape...')
    throw unavailable()
  }
  return parsed.data
}

export async function listProfiles(token: string): Promise<ProfileList> {
  let body: unknown
  try {
    body = await authApi.get<unknown>(`/v1/sso/${env.auth.appId}/ba_profiles/list`, {
      headers: { Authorization: `Bearer ${token}` },
    })
  } catch (err) {
    if (err instanceof ExternalApiError && err.status === 401) {
      throw new UnauthorizedError('Invalid or expired token...')
    }
    if (err instanceof ExternalApiError && err.status === 403) {
      throw new ForbiddenError('Token not valid for this platform...')
    }
    if (err instanceof ExternalApiError && err.status !== undefined) {
      logger.error({ status: err.status }, 'Auth service validate error...')
      throw unavailable()
    }
    logger.error({ err }, 'Auth service unreachable...')
    throw unavailable()
  }

  const parsed = ProfileListSchema.safeParse(body)
  if (!parsed.success) {
    logger.error({ issues: parsed.error.issues }, 'Unexpected Profiles List shape...')
    throw unavailable()
  }
  return parsed.data
}
