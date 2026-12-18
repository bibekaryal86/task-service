import { create } from 'zustand'
import { devtools } from 'zustand/middleware'

import type { ActiveFilter, RecurrenceFilter } from '@/types'

interface TaskState {
  taskFilterAssignedTo: string | null
  taskFilterActive: ActiveFilter | null
  taskFilterRecurrence: RecurrenceFilter | null
  taskFilterTitle: string | null
  taskFilterTaskArea: string[] | null

  setTaskFilterAssignedTo: (v: string | null) => void
  setTaskFilterActive: (v: ActiveFilter | null) => void
  setTaskFilterRecurrence: (v: RecurrenceFilter | null) => void
  setTaskFilterTitle: (v: string | null) => void
  setTaskFilterTaskArea: (v: string[] | null) => void

  showFilters: boolean
  setShowFilters: (show: boolean) => void

  resetTaskState: () => void
}

export const useTaskStore = create<TaskState>()(
  devtools(
    (set) => ({
      taskFilterAssignedTo: null,
      taskFilterActive: 'active',
      taskFilterRecurrence: null,
      taskFilterTitle: null,
      taskFilterTaskArea: null,

      setTaskFilterAssignedTo: (v) => set({ taskFilterAssignedTo: v }, false, 'task/setTaskFilterAssignedTo'),
      setTaskFilterActive: (v) => set({ taskFilterActive: v }, false, 'task/setTaskFilterActive'),
      setTaskFilterRecurrence: (v) => set({ taskFilterRecurrence: v }, false, 'task/setTaskFilterRecurrence'),
      setTaskFilterTitle: (v) => set({ taskFilterTitle: v }, false, 'task/setTaskFilterTitle'),
      setTaskFilterTaskArea: (v) => set({ taskFilterTaskArea: v }, false, 'task/setTaskFilterTaskArea'),

      showFilters: false,
      setShowFilters: (show) => set({ showFilters: show }, false, 'task/setShowFilters'),

      resetTaskState: () =>
        set(
          {
            taskFilterAssignedTo: null,
            taskFilterActive: null,
            taskFilterRecurrence: null,
            taskFilterTitle: null,
            taskFilterTaskArea: null,
            showFilters: false,
          },
          false,
          'task/resetTaskState',
        ),
    }),
    {
      name: 'TaskStore',
      enabled: import.meta.env.MODE !== 'production',
    },
  ),
)
