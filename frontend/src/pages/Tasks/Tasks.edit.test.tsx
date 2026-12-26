import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw/http'
import { permissions } from 'task-service-common'
import { describe, expect, it } from 'vitest'

import {
  ada,
  ALL_PERMISSIONS,
  api,
  at,
  bob,
  CAN_ADD_REMINDER,
  CAN_REMOVE_REMINDER,
  expectDrawerClosed,
  gate,
  inDrawer,
  instance,
  item,
  openTasks,
  pickOption,
  reminder,
  rowOf,
  setUpTasksTests,
  type Task,
  task,
  type User,
} from './Tasks.test.fixtures.ts'

import { useAlertStore } from '@/stores'
import { server } from '@/tests'

setUpTasksTests()

const openTask = async (over: Partial<Task> = {}, options: Parameters<typeof openTasks>[1] = {}) => {
  const page = await openTasks([task('t1', 'Bins', over)], options)
  await page.user.click(screen.getByText('Bins'))
  await inDrawer().findByRole('heading', { name: 'Bins' })
  await waitFor(() => expect(page.backend.sent('GET', '/v1/tasks/t1')).toHaveLength(1))
  return page
}
const field = (name: string | RegExp) => inDrawer().getByLabelText(name)
const formField = (name: string) => inDrawer().getAllByLabelText(name)[0] // the instances section also has an assignee
const fill = (target: HTMLElement, value: string) => fireEvent.change(target, { target: { value } })
const button = (name: string) => inDrawer().getByRole('button', { name })
const save = (user: User) => user.click(button('Save changes'))
const refuse = (method: 'post' | 'patch' | 'delete', path: string) =>
  server.use(http[method](api(path), () => new HttpResponse(null, { status: 500 })))
const expectServerError = async () =>
  expect((await screen.findAllByText('Server error - Please try again later')).length).toBeGreaterThan(0)

describe('opening a task', () => {
  it('asks for its checklist, instances and reminders', async () => {
    const { backend } = await openTask()

    const { search } = backend.sent('GET', '/v1/tasks/t1')[0]
    for (const include of ['includeItems', 'includeInstances', 'includeConfigs'])
      expect(search.get(include)).toBe('true')
  })

  it('fills in the form and says who changed the task last', async () => {
    await openTask({
      description: 'Both of them',
      priority: 'high',
      effort: 'small',
      taskArea: ['Outside'],
      assignedTo: bob.id,
      startDate: at(1, 18),
      endDate: at(20, 9),
      updatedByUser: 'ada',
    })

    expect(field(/^Title/)).toHaveValue('Bins')
    expect(field('Description')).toHaveValue('Both of them')
    expect(field(/^Repeat every/)).toHaveValue(7)
    expect(field('Priority')).toHaveValue('high')
    expect(field('Effort')).toHaveValue('small')
    expect(formField('Assignee')).toHaveValue(bob.id)
    expect(field(/^Start/)).toHaveValue('2026-03-01T18:00')
    expect(field(/^End/)).toHaveValue('2026-03-20T09:00')
    expect(inDrawer().getByText('Outside')).toBeInTheDocument()
    expect(inDrawer().getByText('Updated 2026-03-02 by ada')).toBeInTheDocument()
  })

  it('shows what the list knows meanwhile, and a problem when the task turns out to be unavailable', async () => {
    const hold = gate()
    const { user } = await openTasks([task('t1', 'Bins')])
    server.use(
      http.get(api('/v1/tasks/t1'), async () => {
        await hold.opened
        return new HttpResponse(null, { status: 500 })
      }),
    )
    await user.click(screen.getByText('Bins'))
    expect(await inDrawer().findByRole('heading', { name: 'Bins' })).toBeInTheDocument()

    // Once it is inactive, the list of active tasks no longer has it either
    await user.click(inDrawer().getByRole('switch', { name: /^Active/ }))
    await save(user)

    expect(await inDrawer().findByRole('progressbar')).toBeInTheDocument()
    hold.release()
    expect(await inDrawer().findByText('Couldn’t load this task.')).toBeInTheDocument()

    await user.click(button('Close'))
    await expectDrawerClosed()
  })
})

describe('changing a task', () => {
  it('has nothing to save or reset until something changes', async () => {
    const { user } = await openTask()
    expect(button('Save changes')).toBeDisabled()
    expect(button('Reset')).toBeDisabled()

    fill(field(/^Title/), 'Bins and boxes')
    expect(button('Save changes')).toBeEnabled()

    await user.click(button('Reset'))
    expect(field(/^Title/)).toHaveValue('Bins')
    expect(button('Save changes')).toBeDisabled()
  })

  it('saves, says so, stays open, and updates the list', async () => {
    const { user, backend } = await openTask()
    fill(field(/^Title/), ' Bins and boxes ')

    await save(user)

    expect(await screen.findByText('Task saved')).toBeVisible()
    expect(backend.sent('PATCH', '/v1/tasks/t1').map((r) => r.body)).toEqual([{ title: 'Bins and boxes' }])
    expect(await inDrawer().findByRole('heading', { name: 'BINS AND BOXES' })).toBeInTheDocument()
    await waitFor(() => expect(button('Save changes')).toBeDisabled())
    expect(screen.getAllByText('BINS AND BOXES').length).toBe(2) // the drawer and the list
  })

  it('then shows what was stored, with nothing left to save, and can be changed again', async () => {
    const { user, backend } = await openTask()
    fill(field(/^Title/), 'Boxes')
    fill(field('Description'), 'Both of them')
    await user.type(field('Task Areas'), 'Outside{Enter}')

    await save(user)

    await waitFor(() => expect(field(/^Title/)).toHaveValue('BOXES'))
    expect(field('Description')).toHaveValue('BOTH OF THEM')
    expect(inDrawer().getByText('OUTSIDE')).toBeInTheDocument()
    await waitFor(() => expect(button('Save changes')).toBeDisabled())
    expect(button('Reset')).toBeDisabled()

    fill(field(/^Repeat every/), '3')
    await save(user)
    await waitFor(() => expect(backend.changes()).toHaveLength(2))
    expect(backend.changes()[1].body).toEqual({ recurrence: 3 })
  })

  it.each<[string, () => void, Record<string, unknown>]>([
    ['the description', () => fill(field('Description'), ' Both '), { description: 'Both' }],
    ['the recurrence', () => fill(field(/^Repeat every/), '0'), { recurrence: 0 }],
    ['the priority', () => fill(field('Priority'), 'high'), { priority: 'high' }],
    ['the effort', () => fill(field('Effort'), 'small'), { effort: 'small' }],
    ['the assignee', () => fill(formField('Assignee'), bob.id), { assignedTo: bob.id }],
    ['the start', () => fill(field(/^Start/), '2026-03-03T10:00'), { startDate: at(3) }],
    ['the end', () => fill(field(/^End/), '2026-03-25T10:00'), { endDate: at(25) }],
    ['no end at all', () => fill(field(/^End/), ''), { endDate: null }],
    ['a task area less', () => fireEvent.keyDown(field('Task Areas'), { key: 'Backspace' }), { taskArea: [] }],
    ['active or not', () => fireEvent.click(field(/^Active/)), { isActive: false }],
  ])('sends only what changed: %s', async (_name, change, expected) => {
    const { user, backend } = await openTask({ taskArea: ['Outside'], endDate: at(20) })

    change()
    await save(user)

    await waitFor(() => expect(backend.changes()).toHaveLength(1))
    expect(backend.changes()[0].body).toEqual(expected)
  })

  it('refuses to save without a title', async () => {
    const { user, backend } = await openTask()
    fill(field(/^Title/), '  ')

    await save(user)
    expect(await inDrawer().findByText('Title is required')).toBeInTheDocument()
    expect(backend.changes()).toEqual([])

    await user.click(button('Reset'))
    expect(inDrawer().queryByText('Title is required')).not.toBeInTheDocument()
  })

  it.each([
    ['an end before the start', /^End/, '2026-02-01T10:00', 'endDate must be after startDate'],
    ['an end equal to the start', /^End/, '2026-03-01T10:00', 'endDate must be after startDate'],
    ['a start after the end', /^Start/, '2026-03-21T10:00', 'endDate must be after startDate'],
    ['no start', /^Start/, '', 'Start date is required'],
    ['a fraction of a day', /^Repeat every/, '1.5', 'Valid recurrence is required'],
  ])('refuses %s', async (_name, label, value, message) => {
    const { user, backend } = await openTask({ endDate: at(20) })
    fill(field(/^Title/), 'Boxes')
    fill(field(label), value)

    await save(user)

    expect(await inDrawer().findByText(message)).toBeInTheDocument()
    expect(backend.changes()).toEqual([])
  })

  it('keeps the changes when the server refuses', async () => {
    const { user } = await openTask()
    refuse('patch', '/v1/tasks/t1')
    fill(field(/^Title/), 'Boxes')

    await save(user)

    await expectServerError()
    await waitFor(() => expect(button('Save changes')).toBeEnabled())
    expect(field(/^Title/)).toHaveValue('Boxes')
    expect(screen.queryByText('Task saved')).not.toBeInTheDocument()
  })
})

describe('deleting a task', () => {
  const ask = async (user: User) => {
    await user.click(button('Delete task'))
    const dialog = (await screen.findByText('Delete “Bins”?')).closest('[role=dialog]') as HTMLElement
    return within(dialog)
  }

  it('asks first, and does nothing when cancelled', async () => {
    const { user, backend } = await openTask()

    await user.click((await ask(user)).getByRole('button', { name: 'Cancel' }))

    await waitFor(() => expect(screen.queryByText('Delete “Bins”?')).not.toBeInTheDocument())
    expect(backend.changes()).toEqual([])
  })

  it('deletes the task, says so, closes, and removes it from the list', async () => {
    const { user, backend } = await openTask()
    const alerts: (string | null)[] = []
    const stopListening = useAlertStore.subscribe((s) => alerts.push(s.messageText))

    await user.click((await ask(user)).getByRole('button', { name: 'Delete' }))

    expect(await screen.findByText('Deleted “Bins”')).toBeVisible()
    expect(backend.sent('DELETE', '/v1/tasks/t1')).toHaveLength(1)
    await expectDrawerClosed()
    await waitFor(() => expect(screen.queryByText('Bins')).not.toBeInTheDocument())
    stopListening()
    expect(backend.sent('GET', '/v1/tasks/t1')).toHaveLength(1) // the deleted task is not asked for again
    expect(alerts).toEqual([])
  })

  it('stays open when the server refuses', async () => {
    const { user } = await openTask()
    refuse('delete', '/v1/tasks/t1')

    await user.click((await ask(user)).getByRole('button', { name: 'Delete' }))

    await expectServerError()
    expect(inDrawer().getByRole('heading', { name: 'Bins', hidden: true })).toBeInTheDocument()
  })
})

describe('the checklist of a task', () => {
  const items = () => [item('b', 'Carry', 2), item('a', 'Sort', 1)]
  const newItem = () => inDrawer().getByPlaceholderText('New item')
  const addButton = () => rowOf(newItem()).getByRole('button', { name: 'Add' })
  const itemRow = (title: string) => rowOf(inDrawer().getByDisplayValue(title))

  it('says when it is empty', async () => {
    await openTask()

    expect(inDrawer().getByText('No checklist items.')).toBeInTheDocument()
    expect(addButton()).toBeDisabled()
  })

  it('is shown in order', async () => {
    await openTask({ taskItems: items() })

    const [first, second] = [inDrawer().getByDisplayValue('Sort'), inDrawer().getByDisplayValue('Carry')]
    expect(first.compareDocumentPosition(second)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it.each([
    ['the button', (user: User) => user.click(addButton())],
    ['Enter', (user: User) => user.keyboard('{Enter}')],
  ])('adds an item at the end with %s', async (_name, add) => {
    const { user, backend } = await openTask({ taskItems: items() })

    await user.type(newItem(), ' Hose ')
    await add(user)

    expect(await inDrawer().findByDisplayValue('Hose')).toBeInTheDocument()
    expect(newItem()).toHaveValue('')
    expect(backend.changes().map((r) => r.body)).toEqual([{ title: 'Hose', position: 3, isActive: true }])
  })

  it('adds nothing when Enter is pressed without a title', async () => {
    const { user, backend } = await openTask()

    await user.type(newItem(), '  {Enter}')

    expect(backend.changes()).toEqual([])
  })

  it.each([
    ['leaving the field', '{Tab}'],
    ['pressing Enter', '{Enter}'],
  ])('renames an item on %s, once', async (_name, key) => {
    const { user, backend } = await openTask({ taskItems: items() })
    const title = inDrawer().getByDisplayValue('Sort')

    await user.clear(title)
    await user.type(title, ' Sort out ')
    expect(backend.changes()).toEqual([])
    await user.keyboard(key)

    await waitFor(() => expect(inDrawer().getByDisplayValue('Sort out')).toHaveValue('Sort out'))
    expect(backend.changes().map((r) => [r.path, r.body])).toEqual([['/v1/tasks/t1/items/a', { title: 'Sort out' }]])
  })

  it('puts the title back when it is emptied, and saves nothing', async () => {
    const { user, backend } = await openTask({ taskItems: items() })

    await user.clear(inDrawer().getByDisplayValue('Sort'))
    await user.tab()

    expect(inDrawer().getByDisplayValue('Sort')).toBeInTheDocument()
    expect(backend.changes()).toEqual([])
  })

  it('retires an item with its switch', async () => {
    const { user, backend } = await openTask({ taskItems: items() })

    await user.click(itemRow('Sort').getByRole('switch'))

    await waitFor(() => expect(itemRow('Sort').getByRole('switch')).not.toBeChecked())
    expect(backend.sent('PATCH', '/v1/tasks/t1/items/a')[0].body).toEqual({ isActive: false })
  })

  it('reports when an item cannot be saved', async () => {
    const { user } = await openTask()
    refuse('post', '/v1/tasks/t1/items')

    await user.type(newItem(), 'Hose{Enter}')

    await expectServerError()
    expect(inDrawer().getByText('No checklist items.')).toBeInTheDocument()
  })
})

describe('the instances of a task', () => {
  const cells = () =>
    within(inDrawer().getByRole('table', { name: 'Task instances' }))
      .getAllByRole('row')
      .slice(1)
      .map((row) =>
        within(row)
          .getAllByRole('cell')
          .map((cell) => cell.textContent),
      )
  const addButton = () => rowOf(field('Due')).getByRole('button', { name: 'Add' })
  const assignee = () => rowOf(field('Due')).getByRole('combobox')

  it('says when there are none', async () => {
    await openTask()

    expect(inDrawer().getByText('No instances yet.')).toBeInTheDocument()
    expect(inDrawer().queryByRole('table')).not.toBeInTheDocument()
  })

  it('counts them, and lists the pending ones first, then the latest completed ones', async () => {
    await openTask({
      taskInstances: [
        instance('i1', at(20)),
        instance('i2', at(4), { status: 'completed', completedBy: bob.id, completedAt: at(5) }),
        instance('i3', at(3), { status: 'completed', completedBy: ada.id, completedAt: at(3) }),
        instance('i4', at(12), { assignedTo: '99' }), // no longer a member
        instance('i5', at(6), { status: 'skipped' }),
      ],
    })

    expect(inDrawer().getByText('2 pending · 2 completed')).toBeInTheDocument()
    expect(cells()).toEqual([
      ['Unknown Member', 'PENDING', '2026-03-12', '-'],
      ['Ada Lovelace', 'PENDING', '2026-03-20', '-'],
      ['Ada LovelaceCompleted by Bob Builder', 'COMPLETED', '2026-03-04', '2026-03-05'],
      ['Ada Lovelace', 'COMPLETED', '2026-03-03', '2026-03-03'],
    ])
  })

  it('shows the 25 latest when many were completed', async () => {
    const thirty = Array.from({ length: 30 }, (_, i) =>
      instance(`i${i}`, at(i + 1), { status: 'completed', completedAt: at(i + 1) }),
    )
    await openTask({ taskInstances: thirty })

    expect(cells()).toHaveLength(25)
    expect(cells()[0][2]).toBe('2026-03-30')
    expect(cells().at(-1)![2]).toBe('2026-03-06')
  })

  it('adds a one-off instance for the task’s assignee, and clears the form', async () => {
    const { user, backend } = await openTask()
    expect(addButton()).toBeDisabled()

    fill(field('Due'), '2026-03-15T10:00')
    await user.click(addButton())

    expect(await screen.findByText('One-off instance added')).toBeVisible()
    expect(backend.changes().map((r) => r.body)).toEqual([{ taskId: 't1', dueDate: at(15), status: 'pending' }])
    await waitFor(() => expect(cells()).toEqual([['Ada Lovelace', 'PENDING', '2026-03-15', '-']]))
    expect(field('Due')).toHaveValue('')
  })

  it('adds one for somebody else', async () => {
    const { user, backend } = await openTask()

    fill(field('Due'), '2026-03-15T10:00')
    await pickOption(user, assignee(), bob.name)
    await user.click(addButton())

    await waitFor(() => expect(cells()).toEqual([['Bob Builder', 'PENDING', '2026-03-15', '-']]))
    expect(backend.changes()[0].body).toMatchObject({ assignedTo: bob.id })
  })

  it('keeps the date when the server refuses', async () => {
    const { user } = await openTask()
    refuse('post', '/v1/task-instances')

    fill(field('Due'), '2026-03-15T10:00')
    await user.click(addButton())

    await expectServerError()
    expect(field('Due')).toHaveValue('2026-03-15T10:00')
  })
})

describe('the reminders of a task', () => {
  const chip = { selector: '.MuiChip-label' } // the dropdown can show the same text
  const when = () => inDrawer().queryByRole('combobox', { name: 'When' })
  const addButton = () => rowOf(when()!).getByRole('button', { name: 'Add' })
  const removeButton = (label: string) => inDrawer().queryByRole('button', { name: `Remove reminder ${label}` })

  it('lists the active ones only', async () => {
    await openTask({
      notificationConfigs: [reminder('c1', '1 day', '08:00:00'), reminder('c2', '2 days', '09:00:00', false)],
    })

    expect(inDrawer().getByText('1 day before · 08:00')).toBeInTheDocument()
    expect(inDrawer().queryByText('2 days before · 09:00')).not.toBeInTheDocument()
  })

  it('says so when every reminder was removed', async () => {
    await openTask({ notificationConfigs: [reminder('c1', '1 day', '08:00:00', false)] })

    expect(inDrawer().getByText('No reminders configured.')).toBeInTheDocument()
  })

  it('adds one', async () => {
    const { user, backend } = await openTask()

    await pickOption(user, when()!, '2 days before')
    await user.click(addButton())

    expect(await inDrawer().findByText('2 days before · 06:00')).toBeInTheDocument()
    expect(await screen.findByText('Reminder added')).toBeVisible()
    expect(backend.changes().map((r) => r.body)).toEqual([{ leadTime: '2 days', sendTime: '06:00:00', isActive: true }])
  })

  it('removes one by switching it off, and can add it back', async () => {
    const { user, backend } = await openTask({ notificationConfigs: [reminder('c1', '00:00:00')] })

    await user.click(removeButton('At due time')!)
    await waitFor(() => expect(inDrawer().queryByText('At due time', chip)).not.toBeInTheDocument())
    expect(await screen.findByText('Reminder removed')).toBeVisible()

    await waitFor(() => expect(addButton()).toBeEnabled())
    await user.click(addButton()) // the form starts at the due time

    expect(await inDrawer().findByText('At due time', chip)).toBeInTheDocument()
    expect(backend.changes().map((r) => [r.method, r.path, r.body])).toEqual([
      ['PATCH', '/v1/tasks/t1/notification-configs/c1', { isActive: false }],
      ['PATCH', '/v1/tasks/t1/notification-configs/c1', { isActive: true }],
    ])
  })

  it('does not offer one that is already set, whatever its unused time', async () => {
    await openTask({ notificationConfigs: [reminder('c1', '00:00:00', '08:00:00')] })

    expect(inDrawer().getByText('This reminder is already set.')).toBeInTheDocument()
    expect(addButton()).toBeDisabled()
  })

  it('asks for a time only when the reminder is a day or more ahead', async () => {
    const { user, backend } = await openTask()
    expect(inDrawer().queryByLabelText('At')).not.toBeInTheDocument() // at the due time

    await pickOption(user, when()!, '1 day before')
    fill(field('At'), '09:30')
    await pickOption(user, when()!, '1 hour before')
    expect(inDrawer().queryByLabelText('At')).not.toBeInTheDocument()
    await user.click(addButton())

    expect(await inDrawer().findByText('1 hour before', chip)).toBeInTheDocument()
    expect(backend.changes()[0].body).toEqual({ leadTime: '01:00:00', sendTime: '06:00:00', isActive: true })
  })

  it('stops at ten, not counting removed ones', async () => {
    const nine = ['1 day', '2 days', '3 days', '5 days', '7 days']
      .flatMap((l) => [reminder(`${l}-a`, l, '08:00:00'), reminder(`${l}-b`, l, '09:00:00')])
      .slice(0, 9)
    const { user } = await openTask({ notificationConfigs: [...nine, reminder('gone', '14 days', '08:00:00', false)] })

    await user.click(addButton())

    expect(await inDrawer().findByText('A task can have at most 10 reminders.')).toBeInTheDocument()
    expect(addButton()).toBeDisabled()
  })

  it('shows the error when the server refuses', async () => {
    const { user } = await openTask()
    refuse('post', '/v1/tasks/t1/notification-configs')

    await user.click(addButton())

    await expectServerError()
    expect(inDrawer().getByText('No reminders configured.')).toBeInTheDocument()
  })

  it.each([
    ['neither permission', [], false, false],
    ['only the create permission', [CAN_ADD_REMINDER], true, false],
    ['only the update permission', [CAN_REMOVE_REMINDER], false, true],
  ])('with %s, offers only what is allowed', async (_name, granted, canAdd, canRemove) => {
    await openTask({ notificationConfigs: [reminder('c1', '1 day', '08:00:00')] }, { permissions: granted })

    expect(when() !== null).toBe(canAdd)
    expect(removeButton('1 day before · 08:00') !== null).toBe(canRemove)
  })
})

describe('what each permission allows', () => {
  const { tasks, taskItems, taskInstances } = permissions
  const offered = () => ({
    save: inDrawer().queryByRole('button', { name: 'Save changes' }) !== null,
    reset: inDrawer().queryByRole('button', { name: 'Reset' }) !== null,
    form: !(field(/^Title/) as HTMLInputElement).disabled,
    delete: inDrawer().queryByRole('button', { name: 'Delete task' }) !== null,
    addItem: inDrawer().queryByPlaceholderText('New item') !== null,
    editItem: !(inDrawer().getByDisplayValue('Sort') as HTMLInputElement).disabled,
    retireItem: !(rowOf(inDrawer().getByDisplayValue('Sort')).getByRole('switch') as HTMLInputElement).disabled,
    addInstance: inDrawer().queryByLabelText('Due') !== null,
  })
  const nothing = {
    save: false,
    reset: false,
    form: false,
    delete: false,
    addItem: false,
    editItem: false,
    retireItem: false,
    addInstance: false,
  }

  it.each<[string, string[], Partial<typeof nothing>]>([
    ['no permission', [], {}],
    ['updating tasks', [tasks.update], { save: true, reset: true, form: true }],
    ['deleting tasks', [tasks.delete], { delete: true }],
    ['adding checklist items', [taskItems.create], { addItem: true }],
    ['updating checklist items', [taskItems.update], { editItem: true, retireItem: true }],
    ['adding instances', [taskInstances.create], { addInstance: true }],
  ])('%s', async (_name, granted, expected) => {
    await openTask({ taskItems: [item('a', 'Sort', 1)] }, { permissions: granted })

    expect(offered()).toEqual({ ...nothing, ...expected })
  })

  it('all of them', async () => {
    await openTask({ taskItems: [item('a', 'Sort', 1)] }, { permissions: ALL_PERMISSIONS })

    expect(Object.values(offered())).not.toContain(false)
  })
})
