import type { MemberDto } from 'task-service-common'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { resetAllStores } from './resetAllStores'
import { useAlertStore } from './useAlertStore'
import { useMemberStore } from './useMemberStore'
import { useSpinnerStore } from './useSpinnerStore'
import { useTaskStore } from './useTaskStore'
import { useThemeStore } from './useThemeStore'

import { STORAGE_KEYS, THEME_MODES, type ModalAction } from '@/constants'

const mocks = vi.hoisted(() => ({ clearQueries: vi.fn() }))

vi.mock('@/queries', () => ({ query: { clear: mocks.clearQueries } }))

const dirtyEverything = () => {
  useAlertStore.getState().showAlert('error', 'boom')
  useSpinnerStore.getState().showSpinner()
  useMemberStore.getState().openMemberModal('edit' as ModalAction, { id: '1' } as unknown as MemberDto)
  useTaskStore.getState().setTaskFilterTitle('Bins')
  useTaskStore.getState().setShowFilters(true)
}

beforeEach(() => {
  vi.clearAllMocks()
  useAlertStore.setState(useAlertStore.getInitialState(), true)
  useSpinnerStore.setState(useSpinnerStore.getInitialState(), true)
  useMemberStore.setState(useMemberStore.getInitialState(), true)
  useTaskStore.setState(useTaskStore.getInitialState(), true)
  useThemeStore.setState(useThemeStore.getInitialState(), true)
  sessionStorage.clear()
})

describe('resetAllStores', () => {
  it('resets the alert, spinner, member and task stores', () => {
    dirtyEverything()

    resetAllStores()

    expect(useAlertStore.getState()).toMatchObject({ isOpen: false, messageType: null, messageText: null })
    expect(useSpinnerStore.getState().isLoading).toBe(false)
    expect(useMemberStore.getState()).toMatchObject({
      isMemberModalOpen: false,
      memberModalAction: null,
      selectedMember: null,
    })
    expect(useTaskStore.getState()).toMatchObject({ taskFilterTitle: null, showFilters: false })
  })

  it('clears the query cache exactly once', () => {
    resetAllStores()

    expect(mocks.clearQueries).toHaveBeenCalledTimes(1)
  })

  it('keeps the theme, so a user who logs out stays in dark mode', () => {
    useThemeStore.getState().setTheme(THEME_MODES.DARK)

    resetAllStores()

    expect(useThemeStore.getState().mode).toBe(THEME_MODES.DARK)
    expect(sessionStorage.getItem(STORAGE_KEYS.THEME)).not.toBeNull()
  })

  it('is safe to call when everything is already at its defaults', () => {
    expect(() => resetAllStores()).not.toThrow()
  })
})
