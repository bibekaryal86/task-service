import { useAlertStore } from './useAlertStore.ts'
import { useMemberStore } from './useMemberStore.ts'
import { useSpinnerStore } from './useSpinnerStore.ts'
import { useTaskStore } from './useTaskStore.ts'

import { query } from '@/queries'

export const resetAllStores = () => {
  useAlertStore.getState().resetAlertState()
  useSpinnerStore.getState().resetSpinnerState()
  useMemberStore.getState().resetMemberState()
  useTaskStore.getState().resetTaskState()

  query.clear()
}
