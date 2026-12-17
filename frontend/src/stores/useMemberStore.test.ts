import type { MemberDto } from 'task-service-common'
import { beforeEach, describe, expect, it } from 'vitest'

import { useMemberStore } from './useMemberStore'

import type { ModalAction } from '@/constants'

// The store only holds these values, so any string works as an action. Use real ModalAction values if you prefer.
const action = (name: string) => name as ModalAction
const member = (id: string) => ({ id, name: `Member ${id}` }) as unknown as MemberDto

const state = () => useMemberStore.getState()

beforeEach(() => {
  useMemberStore.setState(useMemberStore.getInitialState(), true)
})

describe('useMemberStore', () => {
  it('starts with the modal closed and nothing selected', () => {
    expect(state()).toMatchObject({ isMemberModalOpen: false, memberModalAction: null, selectedMember: null })
  })

  describe('setSelectedMember', () => {
    it('selects a member without opening the modal', () => {
      const m = member('1')
      state().setSelectedMember(m)

      expect(state().selectedMember).toBe(m)
      expect(state().isMemberModalOpen).toBe(false)
    })

    it('clears the selection with null', () => {
      state().setSelectedMember(member('1'))
      state().setSelectedMember(null)

      expect(state().selectedMember).toBeNull()
    })
  })

  describe('openMemberModal', () => {
    it('opens the modal with the action and member', () => {
      const m = member('1')
      state().openMemberModal(action('edit'), m)

      expect(state()).toMatchObject({ isMemberModalOpen: true, memberModalAction: 'edit', selectedMember: m })
    })

    it('selects no member when none is given (e.g. creating a new one)', () => {
      state().openMemberModal(action('create'))

      expect(state()).toMatchObject({ isMemberModalOpen: true, memberModalAction: 'create', selectedMember: null })
    })

    it('drops a previously selected member when opened without one', () => {
      state().setSelectedMember(member('1'))
      state().openMemberModal(action('create'))

      expect(state().selectedMember).toBeNull()
    })

    it('replaces the member and action when opened again', () => {
      const second = member('2')
      state().openMemberModal(action('edit'), member('1'))
      state().openMemberModal(action('view'), second)

      expect(state()).toMatchObject({ memberModalAction: 'view', selectedMember: second })
    })
  })

  it.each([
    ['closeMemberModal', () => state().closeMemberModal()],
    ['resetMemberState', () => state().resetMemberState()],
  ])('%s closes the modal and clears the action and selection', (_name, run) => {
    state().openMemberModal(action('edit'), member('1'))

    run()

    expect(state()).toMatchObject({ isMemberModalOpen: false, memberModalAction: null, selectedMember: null })
  })
})
