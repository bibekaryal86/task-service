import type { MemberDto } from 'task-service-common'
import { create } from 'zustand'
import { devtools } from 'zustand/middleware'

import { type ModalAction } from '@/constants'

interface MemberState {
  isMemberModalOpen: boolean
  memberModalAction: ModalAction | null

  selectedMember: MemberDto | null
  setSelectedMember: (v: MemberDto | null) => void

  openMemberModal: (action: ModalAction, member?: MemberDto | null) => void
  closeMemberModal: () => void

  resetMemberState: () => void
}

export const useMemberStore = create<MemberState>()(
  devtools(
    (set) => ({
      isMemberModalOpen: false,
      memberModalAction: null,

      selectedMember: null,

      setSelectedMember: (t) => set({ selectedMember: t }, false, 'member/setSelectedMember'),

      openMemberModal: (action, member = null) =>
        set(
          {
            isMemberModalOpen: true,
            memberModalAction: action,
            selectedMember: member,
          },
          false,
          'member/openMemberModal',
        ),

      closeMemberModal: () =>
        set(
          {
            isMemberModalOpen: false,
            memberModalAction: null,
            selectedMember: null,
          },
          false,
          'member/closeMemberModal',
        ),

      resetMemberState: () =>
        set(
          {
            isMemberModalOpen: false,
            memberModalAction: null,
            selectedMember: null,
          },
          false,
          'member/resetMemberState',
        ),
    }),
    {
      name: 'MemberStore',
      enabled: import.meta.env.MODE !== 'production',
    },
  ),
)
