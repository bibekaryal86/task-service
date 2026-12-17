import { createContext, useContext } from 'react'

import { UNKNOWN_COLOR, unknownMember } from '@/constants'
import type { MembersContextValue } from '@/types'

export const MembersContext = createContext<MembersContextValue>({
  error: null,
  isLoading: false,
  me: '',
  members: [],
  getMember: (id) => {
    return { member: { ...unknownMember, id: String(id) }, color: UNKNOWN_COLOR }
  },
})

export const useMembers = (): MembersContextValue => {
  const ctx = useContext(MembersContext)
  if (!ctx) throw new Error('useMembers must be used within a MembersProvider')
  return ctx
}
