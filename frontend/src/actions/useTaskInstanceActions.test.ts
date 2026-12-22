import { renderHook } from '@testing-library/react'
import { type TaskInstanceDto, type TaskInstanceItemDtoClean, TaskInstanceStatusSchema } from 'task-service-common'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { type TaskInstanceActions, useTaskInstanceActions } from './useTaskInstanceActions'

import type { Toast } from '@/types'
import { toIsoDate } from '@/utils'

const m = vi.hoisted(() => {
  const fake = () => ({ mutate: vi.fn(), isPending: false })
  return {
    complete: fake(),
    skip: fake(),
    reopen: fake(),
    update: fake(),
    notify: fake(),
    completeItem: fake(),
    reopenItem: fake(),
  }
})

vi.mock('@/queries', () => ({
  useCompleteTaskInstance: () => m.complete,
  useSkipTaskInstance: () => m.skip,
  useReopenTaskInstance: () => m.reopen,
  useUpdateTaskInstance: () => m.update,
  useNotifyTaskInstance: () => m.notify,
  useCompleteTaskInstanceItem: () => m.completeItem,
  useReopenTaskInstanceItem: () => m.reopenItem,
}))

// Date formatting is not what is under test here, and the real one depends on the machine's timezone.
vi.mock('@/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils')>()),
  formatDate: (date: Date | string | null | undefined) =>
    `FMT(${date instanceof Date ? date.toISOString() : (date ?? '')})`,
}))

type Mutate = ReturnType<typeof vi.fn>
type Callbacks = { onSuccess?: () => void; onError?: (error: Error) => void }

const variablesOf = (mutate: Mutate) => mutate.mock.calls[0]?.[0]
const callbacksOf = (mutate: Mutate) => (mutate.mock.calls[0]?.[1] ?? {}) as Callbacks
const succeed = (mutate: Mutate) => callbacksOf(mutate).onSuccess?.()
const failWith = (mutate: Mutate, message = 'boom') => callbacksOf(mutate).onError?.(new Error(message))

const ME = 'me-id'
const nameOf = (id: string) => `Name(${id})`

const setup = () => {
  const notify = vi.fn<(toast: Toast) => void>()
  const { result } = renderHook(() => useTaskInstanceActions(notify, ME, nameOf))
  return { notify, actions: result.current }
}

const PENDING = TaskInstanceStatusSchema.enum.pending
const NOT_PENDING = Object.values(TaskInstanceStatusSchema.enum).find((status) => status !== PENDING)

const instance = (over: Record<string, unknown> = {}) =>
  ({
    id: 'ti1',
    dueDate: '2026-03-05T10:00:00.000Z',
    assignedTo: 'm2',
    status: PENDING,
    task: { title: 'Bins' },
    taskInstanceItems: [],
    ...over,
  }) as unknown as TaskInstanceDto

const item = (id: string, isCompleted = false) => ({ id, isCompleted }) as unknown as TaskInstanceItemDtoClean

const lastToast = (notify: ReturnType<typeof vi.fn<(toast: Toast) => void>>) => notify.mock.calls.at(-1)![0]

beforeEach(() => {
  for (const fake of Object.values(m)) {
    fake.mutate.mockReset()
    fake.isPending = false
  }
})

describe('reopen', () => {
  it('reopens the instance by id', () => {
    const { actions } = setup()

    actions.reopen(instance())

    expect(variablesOf(m.reopen.mutate)).toBe('ti1')
  })

  it('shows nothing on success, and the error message on failure', () => {
    const { actions, notify } = setup()
    actions.reopen(instance())

    succeed(m.reopen.mutate)
    expect(notify).not.toHaveBeenCalled()

    failWith(m.reopen.mutate, 'Cannot reopen')
    expect(notify).toHaveBeenCalledExactlyOnceWith({ message: 'Cannot reopen' })
  })
})

describe('actions that notify on success', () => {
  const rows: {
    name: string
    run: (actions: TaskInstanceActions, t: TaskInstanceDto) => void
    mutation: { mutate: Mutate }
    variables: unknown
    message: string
    undoable: boolean
  }[] = [
    {
      name: 'complete with all items',
      run: (a, t) => a.complete(t, true),
      mutation: m.complete,
      variables: { id: 'ti1', request: { completeAllItems: true } },
      message: 'Completed “Bins”',
      undoable: true,
    },
    {
      name: 'complete without completing items',
      run: (a, t) => a.complete(t, false),
      mutation: m.complete,
      variables: { id: 'ti1', request: { completeAllItems: false } },
      message: 'Completed “Bins”',
      undoable: true,
    },
    {
      name: 'skip',
      run: (a, t) => a.skip(t),
      mutation: m.skip,
      variables: 'ti1',
      message: 'Skipped “Bins”',
      undoable: true,
    },
    {
      name: 'reschedule',
      run: (a, t) => a.reschedule(t),
      mutation: m.update,
      variables: { id: 'ti1', request: { dueDate: '2026-03-05T10:00:00.000Z' } },
      message: 'Rescheduled to FMT(2026-03-05T10:00:00.000Z)',
      undoable: false,
    },
    {
      name: 'remind',
      run: (a, t) => a.remind(t),
      mutation: m.notify,
      variables: { id: 'ti1', request: {} },
      message: 'Reminder sent to Name(m2)',
      undoable: false,
    },
    {
      name: 'assign',
      run: (a, t) => a.assign(t, 'm3'),
      mutation: m.update,
      variables: { id: 'ti1', request: { assignedTo: 'm3' } },
      message: 'Reassigned to Name(m3)',
      undoable: false,
    },
    {
      name: 'takeOver',
      run: (a, t) => a.takeOver(t),
      mutation: m.update,
      variables: { id: 'ti1', request: { assignedTo: ME } },
      message: 'You took over “Bins”',
      undoable: false,
    },
  ]

  describe.each(rows)('$name', ({ run, mutation, variables, message, undoable }) => {
    it('starts the mutation with the right variables, once', () => {
      const { actions } = setup()

      run(actions, instance())

      expect(mutation.mutate).toHaveBeenCalledTimes(1)
      expect(variablesOf(mutation.mutate)).toEqual(variables)
    })

    it('does not notify until the mutation finishes', () => {
      const { actions, notify } = setup()

      run(actions, instance())

      expect(notify).not.toHaveBeenCalled()
    })

    it(`notifies on success ${undoable ? 'with an undo' : 'without an undo'}`, () => {
      const { actions, notify } = setup()
      run(actions, instance())

      succeed(mutation.mutate)

      expect(notify).toHaveBeenCalledTimes(1)
      const toast = lastToast(notify)
      expect(toast.message).toBe(message)
      if (undoable) expect(toast.undo).toBeTypeOf('function')
      else expect(toast.undo).toBeUndefined()
    })

    it('reports the error message on failure, with no undo', () => {
      const { actions, notify } = setup()
      run(actions, instance())

      failWith(mutation.mutate, 'Server said no')

      expect(notify).toHaveBeenCalledExactlyOnceWith({ message: 'Server said no' })
    })

    if (undoable) {
      it('undo reopens the same instance', () => {
        const { actions, notify } = setup()
        run(actions, instance({ id: 'ti7' }))
        succeed(mutation.mutate)

        lastToast(notify).undo?.()

        expect(variablesOf(m.reopen.mutate)).toBe('ti7')
      })

      it('reports a failed undo with the error message', () => {
        const { actions, notify } = setup()
        run(actions, instance())
        succeed(mutation.mutate)
        lastToast(notify).undo?.()
        notify.mockClear()

        failWith(m.reopen.mutate, 'Cannot undo')

        expect(notify).toHaveBeenCalledExactlyOnceWith({ message: 'Cannot undo' })
      })
    }
  })
})

describe('reschedule', () => {
  it('moves the due date forward by new due date', () => {
    const { actions } = setup()

    actions.reschedule(instance({ dueDate: '2026-03-05T10:00:00.000Z' }))

    expect((variablesOf(m.update.mutate) as { request: { dueDate: string } }).request.dueDate).toBe(
      '2026-03-05T10:00:00.000Z',
    )
  })

  it('converts a date-only due date to an ISO timestamp', () => {
    const { actions } = setup()

    actions.reschedule(instance({ dueDate: '2026-03-05' }))

    expect((variablesOf(m.update.mutate) as { request: { dueDate: string } }).request.dueDate).toBe(
      toIsoDate('2026-03-05'),
    )
  })
})

describe('saveNotes', () => {
  it('updates the notes on the instance', () => {
    const { actions } = setup()

    actions.saveNotes(instance(), 'Bring gloves')

    expect(variablesOf(m.update.mutate)).toEqual({ id: 'ti1', request: { notes: 'Bring gloves' } })
  })

  it('shows nothing on success, and the error message on failure', () => {
    const { actions, notify } = setup()
    actions.saveNotes(instance(), 'x')

    succeed(m.update.mutate)
    expect(callbacksOf(m.update.mutate).onSuccess).toBeUndefined()
    expect(notify).not.toHaveBeenCalled()

    failWith(m.update.mutate, 'Too long')
    expect(notify).toHaveBeenCalledExactlyOnceWith({ message: 'Too long' })
  })
})

describe('toggleItem', () => {
  const vars = { instanceId: 'ti1', itemId: 'i1' }

  describe('on an item that is not completed yet', () => {
    it('completes it, passing instance id first and item id second', () => {
      const { actions } = setup()

      actions.toggleItem(instance(), item('i1', false))

      expect(variablesOf(m.completeItem.mutate)).toEqual(vars)
      expect(m.reopenItem.mutate).not.toHaveBeenCalled()
    })

    it('reports the error message on failure', () => {
      const { actions, notify } = setup()
      actions.toggleItem(instance(), item('i1'))

      failWith(m.completeItem.mutate, 'Cannot complete')

      expect(notify).toHaveBeenCalledExactlyOnceWith({ message: 'Cannot complete' })
    })

    it('stays quiet when other items are still open', () => {
      const t = instance({ taskInstanceItems: [item('i1'), item('i2', false)] })
      const { actions, notify } = setup()
      actions.toggleItem(t, item('i1'))

      succeed(m.completeItem.mutate)

      expect(notify).not.toHaveBeenCalled()
    })

    it.each([
      ['it is the only item', [item('i1')]],
      ['every other item is already done', [item('i1'), item('i2', true), item('i3', true)]],
    ])('announces completion with an undo when %s', (_name, items) => {
      const t = instance({ taskInstanceItems: items })
      const { actions, notify } = setup()
      actions.toggleItem(t, item('i1'))

      succeed(m.completeItem.mutate)

      expect(notify).toHaveBeenCalledTimes(1)
      expect(lastToast(notify).message).toBe('All items done. Completed “Bins”')
      expect(lastToast(notify).undo).toBeTypeOf('function')
    })

    it('does not announce completion when the instance is no longer pending', () => {
      const t = instance({ status: NOT_PENDING, taskInstanceItems: [item('i1')] })
      const { actions, notify } = setup()
      actions.toggleItem(t, item('i1'))

      succeed(m.completeItem.mutate)

      expect(notify).not.toHaveBeenCalled()
    })

    it('undoing the completion reopens the instance', () => {
      const t = instance({ id: 'ti7', taskInstanceItems: [item('i1')] })
      const { actions, notify } = setup()
      actions.toggleItem(t, item('i1'))
      succeed(m.completeItem.mutate)

      lastToast(notify).undo?.()

      expect(variablesOf(m.reopen.mutate)).toBe('ti7')
    })
  })

  describe('on an item that is already completed', () => {
    it('reopens it, passing instance id first and item id second', () => {
      const { actions } = setup()

      actions.toggleItem(instance(), item('i1', true))

      expect(variablesOf(m.reopenItem.mutate)).toEqual(vars)
      expect(m.completeItem.mutate).not.toHaveBeenCalled()
    })

    it('shows nothing on success, and the error message on failure', () => {
      const { actions, notify } = setup()
      actions.toggleItem(instance(), item('i1', true))

      succeed(m.reopenItem.mutate)
      expect(callbacksOf(m.reopenItem.mutate).onSuccess).toBeUndefined()
      expect(notify).not.toHaveBeenCalled()

      failWith(m.reopenItem.mutate, 'Cannot reopen item')
      expect(notify).toHaveBeenCalledExactlyOnceWith({ message: 'Cannot reopen item' })
    })
  })
})

// When an instance has no task attached (e.g. a list endpoint that does not include it), the messages below read
// "Completed “undefined”". These pass while that is the case, and start failing once the title falls back to something
// sensible. When that happens, change it.fails to it.
describe('messages for an instance without a task', () => {
  const noTask = () => instance({ task: undefined, taskInstanceItems: [item('i1')] })

  const cases: [string, (a: TaskInstanceActions, t: TaskInstanceDto) => void, { mutate: Mutate }][] = [
    ['complete', (a, t) => a.complete(t, true), m.complete],
    ['skip', (a, t) => a.skip(t), m.skip],
    ['takeOver', (a, t) => a.takeOver(t), m.update],
    ['toggleItem (last item)', (a, t) => a.toggleItem(t, item('i1')), m.completeItem],
  ]

  for (const [name, run, mutation] of cases) {
    it.fails(`${name} does not say "undefined"`, () => {
      const { actions, notify } = setup()
      run(actions, noTask())
      succeed(mutation.mutate)

      expect(lastToast(notify).message).not.toContain('undefined')
    })
  }
})
