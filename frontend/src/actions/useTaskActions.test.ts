import { renderHook } from '@testing-library/react'
import type { TaskDto } from 'task-service-common'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { type TaskActions, useTaskActions } from './useTaskActions'

// The mutation hooks are replaced with fakes. Each fake's mutate() records its call, and the tests trigger the
// onSuccess / onError callbacks by hand, which is how the component-facing behavior is driven.
const m = vi.hoisted(() => {
  const fake = () => ({ mutate: vi.fn(), isPending: false })
  return {
    createTask: fake(),
    updateTask: fake(),
    deleteTask: fake(),
    createTaskItem: fake(),
    updateTaskItem: fake(),
    deleteTaskItem: fake(),
    createTaskInstance: fake(),
    createConfig: fake(),
    updateConfig: fake(),
  }
})

vi.mock('@/queries', () => ({
  useCreateTask: () => m.createTask,
  useUpdateTask: () => m.updateTask,
  useDeleteTask: () => m.deleteTask,
  useCreateTaskItem: () => m.createTaskItem,
  useUpdateTaskItem: () => m.updateTaskItem,
  useDeleteTaskItem: () => m.deleteTaskItem,
  useCreateTaskInstance: () => m.createTaskInstance,
  useCreateNotificationConfig: () => m.createConfig,
  useUpdateNotificationConfig: () => m.updateConfig,
}))

const saved = { id: 't1', title: 'BINS' }

type Mutate = ReturnType<typeof vi.fn>
type Callbacks = { onSuccess?: (response: unknown) => void; onError?: (error: Error) => void }

const variablesOf = (mutate: Mutate) => mutate.mock.calls[0]?.[0]
const callbacksOf = (mutate: Mutate) => (mutate.mock.calls[0]?.[1] ?? {}) as Callbacks
const succeed = (mutate: Mutate) => callbacksOf(mutate).onSuccess?.({ data: [saved] })
const failWith = (mutate: Mutate, message = 'boom') => callbacksOf(mutate).onError?.(new Error(message))

const setup = () => {
  const notify = vi.fn<(message: string) => void>()
  const { result } = renderHook(() => useTaskActions(notify))
  return { notify, actions: result.current }
}

const request = { title: 'Bins' } as never

beforeEach(() => {
  for (const fake of Object.values(m)) {
    fake.mutate.mockReset()
    fake.isPending = false
  }
})

describe('actions with a success message and an optional onDone', () => {
  const rows: {
    name: string
    run: (actions: TaskActions, onDone?: () => void) => void
    mutation: { mutate: Mutate }
    variables: unknown
    message: string
  }[] = [
    {
      name: 'createTask',
      run: (a, done) => a.createTask(request, done),
      mutation: m.createTask,
      variables: request,
      message: 'Created “Bins”',
    },
    {
      name: 'updateTask',
      run: (a, done) => a.updateTask('t1', request, done),
      mutation: m.updateTask,
      variables: { id: 't1', request },
      message: 'Task saved',
    },
    {
      name: 'deleteTask',
      run: (a, done) => a.deleteTask('t1', 'Bins', done),
      mutation: m.deleteTask,
      variables: 't1',
      message: 'Deleted “Bins”',
    },
    {
      name: 'deleteItem',
      run: (a, done) => a.deleteItem('t1', 'i9', done),
      mutation: m.deleteTaskItem,
      variables: { taskId: 't1', itemId: 'i9' },
      message: 'Item deleted',
    },
    {
      name: 'addInstance',
      run: (a, done) => a.addInstance(request, done),
      mutation: m.createTaskInstance,
      variables: request,
      message: 'One-off instance added',
    },
  ]

  describe.each(rows)('$name', ({ run, mutation, variables, message }) => {
    it('starts the mutation with the right variables, once', () => {
      const { actions } = setup()

      run(actions)

      expect(mutation.mutate).toHaveBeenCalledTimes(1)
      expect(variablesOf(mutation.mutate)).toEqual(variables)
    })

    it('does not notify until the mutation finishes', () => {
      const { actions, notify } = setup()

      run(actions)

      expect(notify).not.toHaveBeenCalled()
    })

    it('notifies and then calls onDone on success', () => {
      const { actions, notify } = setup()
      const onDone = vi.fn()
      run(actions, onDone)

      succeed(mutation.mutate)

      expect(notify).toHaveBeenCalledExactlyOnceWith(message)
      expect(onDone).toHaveBeenCalledTimes(1)
    })

    it('still notifies when no onDone is given', () => {
      const { actions, notify } = setup()
      run(actions)

      expect(() => succeed(mutation.mutate)).not.toThrow()
      expect(notify).toHaveBeenCalledExactlyOnceWith(message)
    })

    it('reports the error message, and skips onDone, on failure', () => {
      const { actions, notify } = setup()
      const onDone = vi.fn()
      run(actions, onDone)

      failWith(mutation.mutate, 'Server said no')

      expect(notify).toHaveBeenCalledExactlyOnceWith('Server said no')
      expect(onDone).not.toHaveBeenCalled()
    })
  })
})

describe('item actions that only report errors', () => {
  const rows: {
    name: string
    run: (actions: TaskActions) => void
    mutation: { mutate: Mutate }
    variables: unknown
  }[] = [
    {
      name: 'addItem',
      run: (a) => a.addItem('t1', request),
      mutation: m.createTaskItem,
      variables: { taskId: 't1', request },
    },
    {
      name: 'updateItem',
      run: (a) => a.updateItem('t1', 'i9', request),
      mutation: m.updateTaskItem,
      variables: { taskId: 't1', itemId: 'i9', request },
    },
  ]

  describe.each(rows)('$name', ({ run, mutation, variables }) => {
    it('starts the mutation with the right variables', () => {
      const { actions } = setup()

      run(actions)

      expect(variablesOf(mutation.mutate)).toEqual(variables)
    })

    it('shows nothing on success, since the list refreshing is the feedback', () => {
      const { actions, notify } = setup()
      run(actions)

      succeed(mutation.mutate)

      expect(callbacksOf(mutation.mutate).onSuccess).toBeUndefined()
      expect(notify).not.toHaveBeenCalled()
    })

    it('reports the error message on failure', () => {
      const { actions, notify } = setup()
      run(actions)

      failWith(mutation.mutate, 'Nope')

      expect(notify).toHaveBeenCalledExactlyOnceWith('Nope')
    })
  })
})

describe('reminders', () => {
  const reminder = { leadTime: '1 day', sendTime: '08:00:00' } as const
  const taskWith = (...notificationConfigs: object[]) => ({ id: 't1', notificationConfigs }) as unknown as TaskDto

  it.each([
    ['there are none', taskWith()],
    ['a removed one has another send time', taskWith({ id: 'c1', ...reminder, sendTime: '09:00:00', isActive: false })],
    ['a removed one has another lead time', taskWith({ id: 'c1', ...reminder, leadTime: '2 days', isActive: false })],
  ])('addReminder creates it when %s', (_name, task) => {
    const { actions, notify } = setup()

    actions.addReminder(task, reminder)

    expect(variablesOf(m.createConfig.mutate)).toEqual({ taskId: 't1', request: { ...reminder, isActive: true } })
    expect(m.updateConfig.mutate).not.toHaveBeenCalled()
    succeed(m.createConfig.mutate)
    expect(notify).toHaveBeenCalledExactlyOnceWith('Reminder added')
  })

  it('addReminder switches the same reminder back on when it was removed before', () => {
    const { actions, notify } = setup()

    actions.addReminder(taskWith({ id: 'c1', ...reminder, isActive: false }), reminder)

    expect(variablesOf(m.updateConfig.mutate)).toEqual({ taskId: 't1', configId: 'c1', request: { isActive: true } })
    expect(m.createConfig.mutate).not.toHaveBeenCalled()
    succeed(m.updateConfig.mutate)
    expect(notify).toHaveBeenCalledExactlyOnceWith('Reminder added')
  })

  it('addReminder reuses a removed one whatever its send time, when the send time is not used', () => {
    const { actions } = setup()
    const removed = { id: 'c1', leadTime: '01:00:00', sendTime: '09:00:00', isActive: false }

    actions.addReminder(taskWith(removed), { leadTime: '01:00:00', sendTime: '06:00:00' })

    expect(variablesOf(m.updateConfig.mutate)).toEqual({ taskId: 't1', configId: 'c1', request: { isActive: true } })
    expect(m.createConfig.mutate).not.toHaveBeenCalled()
  })

  it('removeReminder switches it off', () => {
    const { actions, notify } = setup()

    actions.removeReminder('t1', 'c1')

    expect(variablesOf(m.updateConfig.mutate)).toEqual({ taskId: 't1', configId: 'c1', request: { isActive: false } })
    succeed(m.updateConfig.mutate)
    expect(notify).toHaveBeenCalledExactlyOnceWith('Reminder removed')
  })

  it('report the error message on failure', () => {
    const { actions, notify } = setup()
    actions.addReminder(taskWith(), reminder)
    actions.removeReminder('t1', 'c1')

    failWith(m.createConfig.mutate, 'Cannot add')
    failWith(m.updateConfig.mutate, 'Cannot remove')

    expect(notify.mock.calls).toEqual([['Cannot add'], ['Cannot remove']])
  })
})

describe('pending flags', () => {
  const allFalse = { create: false, update: false, delete: false, instance: false, reminder: false }

  it('are all false when nothing is running', () => {
    expect(setup().actions.pending).toEqual(allFalse)
  })

  it.each([
    ['create', m.createTask],
    ['update', m.updateTask],
    ['delete', m.deleteTask],
    ['instance', m.createTaskInstance],
    ['reminder', m.createConfig],
    ['reminder', m.updateConfig],
  ] as const)('%s follows its own mutation only', (flag, mutation) => {
    mutation.isPending = true

    expect(setup().actions.pending).toEqual({ ...allFalse, [flag]: true })
  })

  it('do not include the item mutations', () => {
    m.createTaskItem.isPending = true
    m.updateTaskItem.isPending = true
    m.deleteTaskItem.isPending = true

    expect(setup().actions.pending).toEqual(allFalse)
  })
})

it('updateTask hands over the task as the server stored it', () => {
  const { actions } = setup()
  const onDone = vi.fn()
  actions.updateTask('t1', request, onDone)

  succeed(m.updateTask.mutate)

  expect(onDone).toHaveBeenCalledExactlyOnceWith(saved)
})
