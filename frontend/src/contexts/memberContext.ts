import { createContext, useContext, useMemo } from 'react'
import type { MemberDto } from 'task-service-common'

import { MEMBER_PALETTE, UNKNOWN_COLOR } from '@/constants'
import { useReadMembers } from '@/queries'
import { useAuthStore } from '@/stores'
import type { MemberDtoWithColor, MembersContextValue } from '@/types'

const unknownMember: MemberDto = {
  createdAt: '',
  createdByUser: '',
  email: 'unknown email',
  history: [],
  id: '',
  name: 'Unknown Member',
  timezone: '',
  updatedAt: '',
  updatedByUser: '',
}

const colorFor = (id: string): string => {
  let h = 0
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return MEMBER_PALETTE[h % MEMBER_PALETTE.length]
}

export const useMembersList = () => {
  const { data, isLoading, error } = useReadMembers()

  const membersList = useMemo<MemberDtoWithColor[]>(() => {
    const raw = data?.members ?? []
    return raw.map((m) => {
      const id = String(m.id)
      return { member: m, color: colorFor(id) }
    })
  }, [data])

  return { data: membersList, isLoading, error }
}

export const useCurrentUserId = (): string => {
  const email = useAuthStore((s) => s.authToken?.profile.email ?? '')
  const { data } = useMembersList()
  return data.find((d) => d.member.email === email)?.member?.id ?? ''
}

export const MembersContext = createContext<MembersContextValue>({
  me: '',
  members: [],
  get: (id) => {
    return { member: { ...unknownMember, id }, color: UNKNOWN_COLOR }
  },
})

export const useMembers = () => useContext(MembersContext)

export const makeMembersGetter =
  (members: MemberDtoWithColor[]) =>
  (id: string): MemberDtoWithColor =>
    members.find((m) => m.member.id === String(id)) ?? { member: unknownMember, color: UNKNOWN_COLOR }
