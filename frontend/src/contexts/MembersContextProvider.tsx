import React, { useMemo } from 'react'

import { MembersContext } from './membersContext'

import { MEMBER_PALETTE, UNKNOWN_COLOR, unknownMember } from '@/constants'
import { useReadMembers } from '@/queries'
import { useAuthStore } from '@/stores'
import type { MemberDtoWithColor, MembersContextValue } from '@/types'

const colorFor = (id: string): string => {
  let h = 0
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return MEMBER_PALETTE[h % MEMBER_PALETTE.length]
}

export const MembersContextProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const { data, isLoading, error } = useReadMembers(isAuthenticated)
  const email = useAuthStore((s) => s.authToken?.profile.email ?? '')

  const value = useMemo<MembersContextValue>(() => {
    const members = (data?.members ?? []).map((m) => ({ member: m, color: colorFor(String(m.id)) }))
    // The server does not tell emails apart by case either
    const me = members.find((m) => m.member.email.toLowerCase() === email.toLowerCase())?.member.id ?? ''
    const getMember = (id: string | number): MemberDtoWithColor =>
      members.find((m) => m.member.id === String(id)) ?? { member: unknownMember, color: UNKNOWN_COLOR }

    return { me, members, getMember, isLoading, error }
  }, [data, email, isLoading, error])

  return <MembersContext.Provider value={value}>{children}</MembersContext.Provider>
}
