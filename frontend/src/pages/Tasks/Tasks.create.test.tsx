import { fireEvent, screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw/http'
import { describe, expect, it } from 'vitest'

import {
  ada,
  api,
  at,
  bob,
  drawerPaper,
  expectDrawerClosed,
  gate,
  inDrawer,
  openTasks,
  pickOption,
  respond,
  setUpTasksTests,
  type User,
} from './Tasks.test.fixtures.ts'

import { server } from '@/tests'

setUpTasksTests()

const openForm = async (options: Parameters<typeof openTasks>[1] = {}) => {
  const page = await openTasks([], options)
  await page.user.click(screen.getByRole('button', { name: 'New task' }))
  await inDrawer().findByRole('heading', { name: 'New task' })
  return page
}
const field = (name: string | RegExp) => inDrawer().getByLabelText(name)
const fill = (name: string | RegExp, value: string) => fireEvent.change(field(name), { target: { value } })
const button = (name: string) => inDrawer().getByRole('button', { name })
const submit = (user: User) => user.click(button('Create task'))
const fillRequired = () => {
  fill(/^Title/, 'Bins')
  fill(/^Repeat every/, '7')
  fill(/^Start/, '2026-03-12T10:00')
}

describe('the new task form', () => {
  it('starts empty, active, and assigned to the user', async () => {
    await openForm()

    expect(field(/^Title/)).toHaveValue('')
    expect(field('Assignee')).toHaveValue(ada.id)
    expect(field('Priority')).toHaveValue('medium')
    expect(field('Effort')).toHaveValue('medium')
    expect(inDrawer().getByRole('switch')).toBeChecked()
    expect(inDrawer().getByText('No checklist items.')).toBeInTheDocument()
    expect(inDrawer().getByText('No reminders will be sent.')).toBeInTheDocument()
  })

  it('explains how often the task repeats', async () => {
    await openForm()
    expect(inDrawer().getByText('0 = once, max 365')).toBeInTheDocument()

    fill(/^Repeat every/, '3')

    expect(inDrawer().getByText('Every 3 days · 0 = once, max 365')).toBeInTheDocument()
  })

  it('creates a task from just the required fields, says so, closes and lists it', async () => {
    const { user, backend } = await openForm()
    fillRequired()

    await submit(user)

    expect(await screen.findByText('Created “Bins”')).toBeVisible()
    await expectDrawerClosed()
    expect(await screen.findByText('Bins')).toBeInTheDocument()
    expect(backend.changes()).toHaveLength(1)
    expect(backend.sent('POST', '/v1/tasks')[0].body).toEqual({
      title: 'Bins',
      recurrence: 7,
      priority: 'medium',
      effort: 'medium',
      assignedTo: ada.id,
      startDate: at(12),
      endDate: null,
      isActive: true,
      items: [],
      notificationConfigs: [],
    })
  })

  it('sends everything that was filled in, tidied up', async () => {
    const { user, backend } = await openForm({ taskAreas: ['Outside'] })
    fill(/^Title/, '  Bins  ')
    fill('Description', '  Both of them ')
    fill(/^Repeat every/, '0')
    fill('Assignee', bob.id)
    fill('Priority', 'high')
    fill('Effort', 'small')
    fill(/^Start/, '2026-03-12T10:00')
    fill(/^End/, '2026-03-20T10:00')
    await pickOption(user, field('Task Areas'), 'Outside')
    await user.type(field('Task Areas'), '  Street {Enter}')
    await user.click(inDrawer().getByRole('switch'))
    for (const name of ['Item 1', 'Item 2', 'Item 3']) {
      await user.click(button('Add item'))
      fill(name, { 'Item 1': ' Sort ', 'Item 2': '  ', 'Item 3': 'Carry' }[name]!) // the blank one is left out
    }
    await user.click(button('Add reminder'))
    await pickOption(user, inDrawer().getByRole('combobox', { name: 'When' }), '1 day before')
    fill('At', '09:30')

    await submit(user)

    await waitFor(() => expect(backend.sent('POST', '/v1/tasks')).toHaveLength(1))
    expect(backend.sent('POST', '/v1/tasks')[0].body).toEqual({
      title: 'Bins',
      description: 'Both of them',
      recurrence: 0,
      priority: 'high',
      effort: 'small',
      taskArea: ['Outside', 'Street'],
      assignedTo: bob.id,
      startDate: at(12),
      endDate: at(20),
      isActive: false,
      items: [{ title: 'Sort' }, { title: 'Carry' }],
      notificationConfigs: [{ leadTime: '1 day', sendTime: '09:30:00' }],
    })
  })

  it('can take back a checklist item or a reminder before saving', async () => {
    const { user } = await openForm()
    await user.click(button('Add item'))
    fill('Item 1', 'Sort')
    await user.click(button('Add item'))
    fill('Item 2', 'Carry')
    await user.click(button('Add reminder'))

    await user.click(inDrawer().getAllByRole('button', { name: 'Remove item' })[0])
    await user.click(button('Remove reminder'))

    expect(field('Item 1')).toHaveValue('Carry')
    expect(inDrawer().queryByLabelText('Item 2')).not.toBeInTheDocument()
    expect(inDrawer().getByText('No reminders will be sent.')).toBeInTheDocument()
  })

  it('allows ten reminders at most', async () => {
    const { user } = await openForm()

    for (let i = 0; i < 10; i += 1) {
      expect(button('Add reminder')).toBeEnabled()
      await user.click(button('Add reminder'))
    }

    expect(button('Add reminder')).toBeDisabled()
  })
})

describe('mistakes in the new task form', () => {
  it('names every missing field, and sends nothing', async () => {
    const { user, backend } = await openForm({ email: 'visitor@example.com' }) // not a member, so nobody is preselected

    await submit(user)

    for (const message of [
      'Title is required',
      'Valid recurrence is required',
      'Select an assignee',
      'Start date is required',
    ]) {
      expect(inDrawer().getByText(message)).toBeInTheDocument()
    }
    expect(backend.changes()).toEqual([])
  })

  it.each([
    ['366', false],
    ['365', true],
    ['0', true],
    ['-1', false],
    ['1.5', false],
  ])('a task repeating every %s days is accepted: %s', async (days, accepted) => {
    const { user, backend } = await openForm()
    fillRequired()
    fill(/^Repeat every/, days)

    await submit(user)

    if (accepted) await waitFor(() => expect(backend.changes()).toHaveLength(1))
    else {
      expect(await inDrawer().findByText('Valid recurrence is required')).toBeInTheDocument()
      expect(backend.changes()).toEqual([])
    }
  })

  it('refuses a title of only spaces', async () => {
    const { user, backend } = await openForm()
    fillRequired()
    fill(/^Title/, '   ')

    await submit(user)

    expect(await inDrawer().findByText('Title is required')).toBeInTheDocument()
    expect(backend.changes()).toEqual([])
  })

  it('refuses an end that is not after the start, until it is corrected', async () => {
    const { user, backend } = await openForm()
    fillRequired()
    fill(/^End/, '2026-03-12T10:00')

    await submit(user)
    expect(await inDrawer().findByText('endDate must be after startDate')).toBeInTheDocument()
    expect(backend.changes()).toEqual([])

    fill(/^End/, '2026-03-12T10:01')
    await submit(user)
    expect(await screen.findByText('Created “Bins”')).toBeVisible()
  })

  it('refuses two reminders at the same moment', async () => {
    const { user, backend } = await openForm()
    fillRequired()
    await user.click(button('Add reminder'))
    await user.click(button('Add reminder'))

    await submit(user)

    expect(await inDrawer().findByText('Duplicate notification config')).toBeInTheDocument()
    expect(backend.changes()).toEqual([])
  })
})

describe('sending and leaving the new task form', () => {
  it('is locked while the request is in flight', async () => {
    const hold = gate()
    const { user } = await openForm()
    server.use(
      http.post(api('/v1/tasks'), async () => {
        await hold.opened
        return respond([])
      }),
    )
    fillRequired()

    await submit(user)

    expect(await inDrawer().findByRole('button', { name: 'Creating…' })).toBeDisabled()
    expect(button('Cancel')).toBeDisabled()
    expect(field(/^Title/)).toBeDisabled()

    hold.release()
    await expectDrawerClosed()
  })

  it('keeps what was typed when the server refuses', async () => {
    const { user } = await openForm()
    server.use(http.post(api('/v1/tasks'), () => new HttpResponse(null, { status: 500 })))
    fillRequired()

    await submit(user)

    expect((await screen.findAllByText('Server error - Please try again later')).length).toBeGreaterThan(0)
    expect(screen.queryByText('Created “Bins”')).not.toBeInTheDocument()
    await waitFor(() => expect(button('Create task')).toBeEnabled())
    expect(field(/^Title/)).toHaveValue('Bins')
  })

  it('forgets what was typed when it is cancelled', async () => {
    const { user, backend } = await openForm()
    fill(/^Title/, 'Never mind')

    await user.click(button('Cancel'))
    await expectDrawerClosed()
    expect(backend.changes()).toEqual([])

    await user.click(screen.getByRole('button', { name: 'New task' }))
    expect(drawerPaper()).toBeInTheDocument()
    expect(field(/^Title/)).toHaveValue('')
  })
})
