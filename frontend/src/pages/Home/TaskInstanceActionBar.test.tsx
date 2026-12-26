import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { permissions, type TaskInstanceDto, TaskInstanceStatusSchema } from 'task-service-common'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { TaskInstanceActionBar } from './TaskInstanceActionBar.tsx'

import { resetApp, signIn } from '@/tests'

// The bar is used in the home page drawer and in the calendar. Its rules are tested here, on their own; the page tests
// only check that its actions reach the server. "Today" is Wednesday 11 March 2026.

const { complete: CAN_COMPLETE, update: CAN_UPDATE, notify: CAN_NOTIFY } = permissions.taskInstances
const ALL = [CAN_COMPLETE, CAN_UPDATE, CAN_NOTIFY]
const { pending: PENDING, completed: COMPLETED, skipped: SKIPPED } = TaskInstanceStatusSchema.enum

const instance = (over: Record<string, unknown> = {}) =>
  ({
    id: 'p1',
    status: PENDING,
    dueDate: new Date(2026, 2, 11, 18).toISOString(),
    task: { title: 'Plain', recurrence: 7 },
    ...over,
  }) as unknown as TaskInstanceDto

const setup = ({
  taskInstance = instance(),
  granted = ALL,
  showReadOnlyLabel,
}: { taskInstance?: TaskInstanceDto; granted?: string[]; showReadOnlyLabel?: boolean } = {}) => {
  signIn({ permissions: granted })
  const handlers = { onComplete: vi.fn(), skip: vi.fn(), reopen: vi.fn(), reschedule: vi.fn(), remind: vi.fn() }
  render(
    <TaskInstanceActionBar
      taskInstance={taskInstance}
      {...handlers}
      {...(showReadOnlyLabel === undefined ? {} : { showReadOnlyLabel })}
    />,
  )
  return { user: userEvent.setup(), handlers, taskInstance }
}

const popover = () => document.querySelector('.MuiPopover-paper') as HTMLElement
const dateField = () => popover().querySelector('input[type=date]') as HTMLInputElement
const pickDate = (value: string) => fireEvent.change(dateField(), { target: { value } })
const confirm = (name: 'Complete' | 'Reschedule') => within(popover()).getByRole('button', { name })

beforeEach(() => {
  resetApp()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 2, 11, 12, 0))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('which actions are offered', () => {
  it.each([
    ['pending', 'every permission', PENDING, ALL, ['Complete', 'Skip', 'Reschedule', 'Send reminder']],
    ['pending', 'only complete', PENDING, [CAN_COMPLETE], ['Complete', 'Skip']],
    ['pending', 'only update', PENDING, [CAN_UPDATE], ['Reschedule']],
    ['pending', 'only notify', PENDING, [CAN_NOTIFY], ['Send reminder']],
    ['pending', 'no permission', PENDING, [], []],
    ['completed', 'every permission', COMPLETED, ALL, ['Reopen', 'Reschedule']],
    ['completed', 'only notify', COMPLETED, [CAN_NOTIFY], []],
    ['skipped', 'every permission', SKIPPED, ALL, ['Reopen', 'Reschedule']],
  ])('a %s task, with %s', (_status, _permission, status, granted, expected) => {
    setup({ taskInstance: instance({ status }), granted })

    expect(screen.queryAllByRole('button').map((button) => button.textContent)).toEqual(expected)
  })

  it.each([
    ['shown without any permission', [], undefined, true],
    ['hidden on request', [], false, false],
    ['absent with any one permission', [CAN_NOTIFY], undefined, false],
  ])('the read-only label is %s', (_name, granted, showReadOnlyLabel, shown) => {
    setup({ granted, ...(showReadOnlyLabel === undefined ? {} : { showReadOnlyLabel }) })

    expect(screen.queryByText('Read-only') !== null).toBe(shown)
  })
})

describe('actions without a date', () => {
  it.each([
    ['Skip', 'skip', PENDING],
    ['Send reminder', 'remind', PENDING],
    ['Reopen', 'reopen', COMPLETED],
  ] as const)('%s runs straight away', async (name, handler, status) => {
    const { user, handlers, taskInstance } = setup({ taskInstance: instance({ status }) })

    await user.click(screen.getByRole('button', { name }))

    expect(handlers[handler]).toHaveBeenCalledExactlyOnceWith(taskInstance)
  })
})

describe('picking a date', () => {
  const open = async (mode: 'Complete' | 'Reschedule', recurrence = 7) => {
    const bar = setup({ taskInstance: instance({ task: { title: 'Plain', recurrence } }) })
    await bar.user.click(screen.getByRole('button', { name: mode }))
    return bar
  }

  it.each([
    ['Complete', '2026-03-11', 'today'],
    ['Reschedule', '2026-03-12', 'tomorrow'],
  ] as const)('%s proposes %s (%s)', async (mode, date, _day) => {
    await open(mode)

    expect(dateField()).toHaveValue(date)
    expect(confirm(mode)).toBeEnabled()
  })

  it.each([
    ['Complete', 'weekly', 7, '2026-03-03', false],
    ['Complete', 'weekly', 7, '2026-03-04', true], // one recurrence back
    ['Complete', 'weekly', 7, '2026-03-11', true], // today
    ['Complete', 'weekly', 7, '2026-03-12', false],
    ['Complete', 'one-off', 0, '2025-01-01', true], // no oldest date
    ['Complete', 'one-off', 0, '2026-03-12', false],
    ['Reschedule', 'weekly', 7, '2026-03-11', false],
    ['Reschedule', 'weekly', 7, '2026-03-12', true], // tomorrow
    ['Reschedule', 'weekly', 7, '2026-03-18', true], // one recurrence ahead
    ['Reschedule', 'weekly', 7, '2026-03-19', false],
    ['Reschedule', 'one-off', 0, '2026-03-11', false],
    ['Reschedule', 'one-off', 0, '2027-12-31', true], // no furthest date
  ] as const)('%s, for a %s task (every %i days): %s allowed: %s', async (mode, _kind, recurrence, date, allowed) => {
    await open(mode, recurrence)

    pickDate(date)

    expect(confirm(mode).hasAttribute('disabled')).toBe(!allowed)
  })

  it('hands over the completion date and closes', async () => {
    const { user, handlers, taskInstance } = await open('Complete')
    pickDate('2026-03-09')

    await user.click(confirm('Complete'))

    expect(handlers.onComplete).toHaveBeenCalledExactlyOnceWith({ ...taskInstance, completedAt: '2026-03-09' })
    expect(handlers.reschedule).not.toHaveBeenCalled()
    await waitFor(() => expect(popover()).not.toBeInTheDocument())
  })

  it('hands over the new due date, at the same time of day, and closes', async () => {
    const { user, handlers, taskInstance } = await open('Reschedule')
    pickDate('2026-03-14')

    await user.click(confirm('Reschedule'))

    expect(handlers.reschedule).toHaveBeenCalledExactlyOnceWith({
      ...taskInstance,
      dueDate: new Date(2026, 2, 14, 18).toISOString(),
    })
    expect(handlers.onComplete).not.toHaveBeenCalled()
    await waitFor(() => expect(popover()).not.toBeInTheDocument())
  })

  it('does nothing when cancelled, and starts afresh the next time', async () => {
    const { user, handlers } = await open('Complete')
    pickDate('2026-03-09')

    await user.click(within(popover()).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(popover()).not.toBeInTheDocument())
    expect(handlers.onComplete).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Complete' }))
    expect(dateField()).toHaveValue('2026-03-11')
  })

  it('ignores an emptied date field', async () => {
    await open('Complete')

    pickDate('')

    expect(dateField()).toHaveValue('2026-03-11')
    expect(confirm('Complete')).toBeEnabled()
  })
})
