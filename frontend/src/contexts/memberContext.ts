import { createContext, useContext, useMemo } from 'react'

import { MEMBER_PALETTE, UNKNOWN_COLOR } from '@/constants'
import { useReadMembers } from '@/queries'
import { useAuthStore } from '@/stores'
import type { MemberLite, MembersLiteContextValue } from '@/types'

const colorFor = (id: string): string => {
  let h = 0
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return MEMBER_PALETTE[h % MEMBER_PALETTE.length]
}

export const useMemberLiteList = () => {
  const { data, isLoading, error } = useReadMembers()

  const members = useMemo<MemberLite[]>(() => {
    const raw = data?.members ?? []
    return raw.map((m) => {
      const id = String(m.id)
      return { id, name: m.name, email: m.email, color: colorFor(id) }
    })
  }, [data])

  return { members, isLoading, error }
}

export const useCurrentUserId = (): string => {
  const email = useAuthStore((s) => s.authToken?.profile.email ?? '')
  const { members } = useMemberLiteList()
  return members.find((m) => m.email === email)?.id ?? ''
}

export const MembersLiteContext = createContext<MembersLiteContextValue>({
  me: '',
  members: [],
  get: (id) => ({ id, name: 'Unknown', email: 'unknown', color: UNKNOWN_COLOR }),
})

export const useMembersLite = () => useContext(MembersLiteContext)

export const makeMembersLiteGetter =
  (members: MemberLite[]) =>
  (id: string): MemberLite =>
    members.find((member) => member.id === String(id)) ?? {
      id: String(id),
      name: 'Unknown',
      email: 'unknown',
      color: UNKNOWN_COLOR,
    }
