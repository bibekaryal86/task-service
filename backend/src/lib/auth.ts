import { createHash } from 'node:crypto'

import { z } from 'zod'

import { usersCache } from '@/config/cache'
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

export const ProfileSchema = z.looseObject({
  id: z.number(),
  firstName: z.string(),
  lastName: z.string(),
  email: z.string(),
})

export const ProfileListSchema = z.object({
  profiles: z.array(ProfileSchema),
})

export type AuthToken = z.infer<typeof AuthTokenSchema>
export type Profile = z.infer<typeof ProfileSchema>
export type ProfileList = z.infer<typeof ProfileListSchema>

const unavailable = () => new AppError(503, 'AUTH_UNAVAILABLE', 'Authentication service unavailable')

const authApi = createAxiosClient({
  baseURL: env.auth.apiBaseUrl,
  serviceName: 'authsvc',
  timeoutMs: 3000,
})

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

const getAuthHeaders = (authType: string, token: string) => ({
  Authorization: `${authType} ${token}`,
})

async function requestAuth<T>(
  path: string,
  authHeader: { Authorization: string },
  schema: z.ZodType<T>,
  operation: string,
): Promise<T> {
  let body: unknown

  try {
    body = await authApi.get<unknown>(path, {
      headers: authHeader,
    })
  } catch (err) {
    if (err instanceof ExternalApiError) {
      switch (err.status) {
        case 401:
          throw new UnauthorizedError('Invalid or expired token...')
        case 403:
          throw new ForbiddenError('Token not valid for this platform...')
      }

      if (err.status !== undefined) {
        logger.error({ status: err.status, operation }, 'Auth service request error...')
        throw unavailable()
      }
    }

    logger.error({ err, operation }, 'Auth service unreachable...')
    throw unavailable()
  }

  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    logger.error({ issues: parsed.error.issues, operation }, `Unexpected ${operation} response shape...`)
    throw unavailable()
  }

  return parsed.data
}

export async function validateToken(token: string): Promise<AuthToken> {
  const authHeader = getAuthHeaders('Bearer', token)
  return requestAuth(`/v1/sso/${env.auth.appId}/validate/token`, authHeader, AuthTokenSchema, 'validateToken')
}

export async function listProfiles(): Promise<Profile[]> {
  try {
    if (usersCache.size > 0) {
      return usersCache.getAll()
    }

    const token = Buffer.from(`${env.auth.basicUser}:${env.auth.basicPassword}`).toString('base64')
    const authHeader = getAuthHeaders('Basic', token)
    const result = await requestAuth(
      `/v1/sso/${env.auth.appId}/ba_profiles/list`,
      authHeader,
      ProfileListSchema,
      'listProfiles',
    )

    result.profiles.map((p) => usersCache.set(p.id, p))
    return result.profiles
  } catch {
    // eat exception, this should be not breaking
    return []
  }
}
