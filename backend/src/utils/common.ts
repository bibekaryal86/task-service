import { SYSTEM_ACTOR_ID, SYSTEM_ACTOR_NAME } from '@/config/constants'
import type { Profile } from '@/lib/authsvc'

export const isEmptyString = (value: string) => value === null || value === undefined || value === ''

export const isInteger = (s: string) => /^[+-]?\d+$/.test(s)

export function toInteger(s: string) {
  if (!isInteger(s)) {
    // throw new Error(`NumberFormatException: For input string: "${s}"`)
    // don't throw but swallow error
    return BigInt(0)
  }
  return BigInt(s)
}

export const toString = (v: number | bigint | null): string => (v ? v.toString() : '')

export const toIsoString = (v: Date | string | null): string => (v == null ? '' : new Date(v).toISOString())

export const toNumber = (v: number | string | bigint | null): number => (v == null ? 0 : Number(v))

export const toObject = (v: unknown): Record<string, unknown> | null =>
  v == null ? null : typeof v === 'string' ? (JSON.parse(v) as Record<string, unknown>) : (v as Record<string, unknown>)

export function getProfileUser(id: number, profiles: Profile[]) {
  if (id === SYSTEM_ACTOR_ID) {
    return SYSTEM_ACTOR_NAME
  }

  const profile = profiles.find((item) => item.id === id)

  if (!profile) {
    return ''
  }

  return `${profile.firstName} ${profile.lastName}`.trim()
}

export function getMemoryUsageMB(): Record<string, number> {
  const { rss, heapTotal, heapUsed, external, arrayBuffers } = process.memoryUsage()
  return Object.fromEntries(
    Object.entries({ rss, heapTotal, heapUsed, external, arrayBuffers }).map(([key, bytes]) => [
      key,
      Number((bytes / 1024 ** 2).toFixed(2)),
    ]),
  )
}
