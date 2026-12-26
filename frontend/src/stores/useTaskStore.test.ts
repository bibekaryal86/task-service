import { beforeEach, describe, expect, it } from 'vitest'

import { useTaskStore } from './useTaskStore'

const state = () => useTaskStore.getState()

const initialFilters = {
  taskFilterAssignedTo: null,
  taskFilterActive: 'active',
  taskFilterRecurrence: null,
  taskFilterTitle: null,
  taskFilterTaskArea: null,
}

beforeEach(() => {
  useTaskStore.setState(useTaskStore.getInitialState(), true)
})

describe('useTaskStore', () => {
  it('starts with no filters and the filter panel hidden', () => {
    expect(state()).toMatchObject({ ...initialFilters, showFilters: false })
  })

  describe('filter setters', () => {
    // Each setter must change its own field and leave every other filter alone.
    it.each([
      ['setTaskFilterAssignedTo', 'taskFilterAssignedTo', 'user-1'],
      ['setTaskFilterActive', 'taskFilterActive', 'active' as never],
      ['setTaskFilterRecurrence', 'taskFilterRecurrence', 'weekly' as never],
      ['setTaskFilterTitle', 'taskFilterTitle', 'Bins'],
      ['setTaskFilterTaskArea', 'taskFilterTaskArea', ['kitchen', 'garden']],
    ] as const)('%s only changes %s', (setter, field, value) => {
      ;(state()[setter] as (v: unknown) => void)(value)

      expect(state()).toMatchObject({ ...initialFilters, [field]: value })
    })

    it('can set a filter back to null', () => {
      state().setTaskFilterTitle('Bins')
      state().setTaskFilterTitle(null)

      expect(state().taskFilterTitle).toBeNull()
    })

    it('keeps several filters at once', () => {
      state().setTaskFilterAssignedTo('user-1')
      state().setTaskFilterTitle('Bins')

      expect(state()).toMatchObject({ taskFilterAssignedTo: 'user-1', taskFilterTitle: 'Bins' })
    })
  })

  it('setShowFilters shows and hides the filter panel', () => {
    state().setShowFilters(true)
    expect(state().showFilters).toBe(true)

    state().setShowFilters(false)
    expect(state().showFilters).toBe(false)
  })

  it.each([
    ['clearTaskFilters', 'clears every filter, also the one for active tasks', null],
    ['resetTaskState', 'goes back to how the page starts, with active tasks only', 'active'],
  ] as const)('%s %s, and hides the panel', (reset, _name, active) => {
    state().setTaskFilterAssignedTo('user-1')
    state().setTaskFilterActive('inactive')
    state().setTaskFilterRecurrence('weekly' as never)
    state().setTaskFilterTitle('Bins')
    state().setTaskFilterTaskArea(['kitchen'])
    state().setShowFilters(true)

    state()[reset]()

    expect(state()).toMatchObject({ ...initialFilters, taskFilterActive: active, showFilters: false })
  })
})
