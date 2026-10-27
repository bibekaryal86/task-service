import type { Profile } from '@/lib/auth'

export const isEmptyString = (value: string) => value === null || value === undefined || value === ''

export const isInteger = (s: string) => /^[+-]?\d+$/.test(s)

export function toInteger(s: string) {
  if (!isInteger(s)) {
    // throw new Error(`NumberFormatException: For input string: "${s}"`)
    // don't throw but swallow error
    return 0
  }
  return Number(s)
}

export function getProfileUser(id: number, profiles: Profile[]) {
  const profile = profiles.find((item) => item.id === id)

  if (!profile) {
    return ''
  }

  return `${profile.firstName} ${profile.lastName}`.trim()
}
