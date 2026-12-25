import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw/http'
import { permissions } from 'task-service-common'
import { beforeEach, describe, expect, it } from 'vitest'

import { BASE_URL } from '@/constants'
import { renderApp, resetApp, server } from '@/tests'

const CAN_ADD = permissions.notificationConfigs.create
const CAN_REMOVE = permissions.notificationConfigs.update

const api = (path: string) => `${window.location.origin}${BASE_URL}${path}`
const ada = { id: '7', name: 'Ada Lovelace', email: 'ada@example.com' }

interface Config {
  id: string
  leadTime: string
  sendTime: string
  isActive: boolean
}
const config = (id: string, leadTime: string, sendTime: string, isActive = true): Config => ({
  id,
  leadTime,
  sendTime,
  isActive,
})

/** A server with one task, whose reminders behave as in the real one: a duplicate is refused with 409. */
const startBackend = (initial: Config[]) => {
  const configs = initial.map((c) => ({ ...c }))
  const sent: { method: string; body: unknown }[] = []
  const task = () => ({
    id: 't1',
    title: 'Bins',
    description: '',
    recurrence: 7,
    priority: 'medium',
    effort: 'medium',
    taskArea: [],
    assignedTo: ada.id,
    startDate: '2026-03-01T10:00:00.000Z',
    endDate: null,
    isActive: true,
    updatedAt: '2026-03-01T10:00:00.000Z',
    taskItems: [],
    taskInstances: [],
    history: [],
    notificationConfigs: configs,
  })
  const respond = (data: unknown[]) =>
    HttpResponse.json({
      data,
      metadata: { responsePageInfo: { pageNumber: 1, perPage: 20, totalItems: data.length, totalPages: 1 } },
    })

  server.use(
    http.get(api('/v1/members'), () => respond([ada])),
    http.get(api('/v1/tasks/task-areas'), () => respond([])),
    http.get(api('/v1/tasks'), () => respond([task()])),
    http.get(api('/v1/tasks/t1'), () => respond([task()])),
    http.post(api('/v1/tasks/t1/notification-configs'), async ({ request }) => {
      const body = (await request.json()) as Omit<Config, 'id'>
      sent.push({ method: 'POST', body })
      if (configs.some((c) => c.leadTime === body.leadTime && c.sendTime === body.sendTime)) {
        return new HttpResponse(null, { status: 409 })
      }
      configs.push({ id: `new-${configs.length}`, ...body })
      return respond([configs.at(-1)])
    }),
    http.patch(api('/v1/tasks/t1/notification-configs/:id'), async ({ request, params }) => {
      const body = (await request.json()) as Partial<Config>
      sent.push({ method: `PATCH ${String(params.id)}`, body })
      const target = configs.find((c) => c.id === params.id)!
      Object.assign(target, body)
      return respond([target])
    }),
  )
  return { sent }
}

const openTask = async (configs: Config[], granted = [CAN_ADD, CAN_REMOVE]) => {
  const backend = startBackend(configs)
  const { user } = renderApp('/tasks', { signedIn: true, permissions: granted })
  await user.click(await screen.findByText('Bins'))
  const drawer = within(await screen.findByRole('dialog'))
  await drawer.findByText('Reminders')
  return { user, drawer, backend }
}
type Drawer = Awaited<ReturnType<typeof openTask>>['drawer']

const removeButton = (drawer: Drawer, label: string) =>
  drawer.queryByRole('button', { name: `Remove reminder ${label}`, hidden: true })
const addButton = (drawer: Drawer) => {
  const row = drawer.getByRole('combobox', { name: 'When' }).closest('.MuiStack-root') as HTMLElement
  return within(row).getByRole('button', { name: 'Add' })
}

beforeEach(resetApp)

describe('reminders of an existing task', () => {
  it('lists the active ones only', async () => {
    const { drawer } = await openTask([config('c1', '1 day', '08:00:00'), config('c2', '2 days', '09:00:00', false)])

    expect(await drawer.findByText('1 day before · 08:00')).toBeInTheDocument()
    expect(drawer.queryByText('2 days before · 09:00')).not.toBeInTheDocument()
  })

  it('says so when every reminder was removed', async () => {
    const { drawer } = await openTask([config('c1', '1 day', '08:00:00', false)])

    expect(await drawer.findByText('No reminders configured.')).toBeInTheDocument()
  })

  it('adds a reminder', async () => {
    const { user, drawer, backend } = await openTask([])

    await user.click(drawer.getByRole('combobox', { name: 'When' }))
    await user.click(await screen.findByRole('option', { name: '2 days before' }))
    await user.click(addButton(drawer))

    expect(await drawer.findByText('2 days before · 06:00')).toBeInTheDocument()
    expect(await screen.findByText('Reminder added')).toBeVisible()
    expect(backend.sent).toEqual([
      { method: 'POST', body: { leadTime: '2 days', sendTime: '06:00:00', isActive: true } },
    ])
  })

  it('removes a reminder by switching it off, and can add it back', async () => {
    const { user, drawer, backend } = await openTask([config('c1', '00:00:00', '06:00:00')])
    const label = 'At due time'
    const chip = { selector: '.MuiChip-label' } // the dropdown shows the same text
    await drawer.findByText(label, chip)

    await user.click(removeButton(drawer, label)!)

    await waitFor(() => expect(drawer.queryByText(label, chip)).not.toBeInTheDocument())
    expect(await screen.findByText('Reminder removed')).toBeVisible()

    await waitFor(() => expect(addButton(drawer)).toBeEnabled())
    await user.click(addButton(drawer)) // the form starts at the due time

    expect(await drawer.findByText(label, chip)).toBeInTheDocument()
    expect(backend.sent).toEqual([
      { method: 'PATCH c1', body: { isActive: false } },
      { method: 'PATCH c1', body: { isActive: true } },
    ])
  })

  it('does not offer to add a reminder that is already set', async () => {
    const { drawer } = await openTask([config('c1', '00:00:00', '06:00:00')])

    expect(await drawer.findByText('This reminder is already set.')).toBeInTheDocument()
    expect(addButton(drawer)).toBeDisabled()
  })

  it('asks for a time only when the reminder is a day or more ahead', async () => {
    const { user, drawer, backend } = await openTask([])
    const choose = async (name: string) => {
      await user.click(drawer.getByRole('combobox', { name: 'When' }))
      await user.click(await screen.findByRole('option', { name }))
    }
    expect(drawer.queryByLabelText('At')).not.toBeInTheDocument() // at the due time

    await choose('1 day before')
    fireEvent.change(drawer.getByLabelText('At'), { target: { value: '09:30' } })
    await choose('1 hour before')
    expect(drawer.queryByLabelText('At')).not.toBeInTheDocument()
    await user.click(addButton(drawer))

    expect(await drawer.findByText('1 hour before', { selector: '.MuiChip-label' })).toBeInTheDocument()
    expect(backend.sent[0].body).toEqual({ leadTime: '01:00:00', sendTime: '06:00:00', isActive: true })
  })

  it('treats reminders at the due time as the same one, whatever their stored time', async () => {
    const { drawer } = await openTask([config('c1', '00:00:00', '08:00:00')])

    expect(await drawer.findByText('This reminder is already set.')).toBeInTheDocument()
    expect(addButton(drawer)).toBeDisabled()
  })

  it('stops at ten reminders, not counting removed ones', async () => {
    const leads = ['1 day', '2 days', '3 days', '5 days', '7 days']
    const nine = leads.flatMap((l) => [config(`${l}-a`, l, '08:00:00'), config(`${l}-b`, l, '09:00:00')]).slice(0, 9)
    const { user, drawer } = await openTask([...nine, config('gone', '14 days', '08:00:00', false)])
    await waitFor(() => expect(addButton(drawer)).toBeEnabled())

    await user.click(addButton(drawer))

    expect(await drawer.findByText('A task can have at most 10 reminders.')).toBeInTheDocument()
    expect(addButton(drawer)).toBeDisabled()
  })

  it('shows the error when the server refuses', async () => {
    const { user, drawer } = await openTask([])
    server.use(http.post(api('/v1/tasks/t1/notification-configs'), () => new HttpResponse(null, { status: 403 })))

    await user.click(addButton(drawer))

    expect((await screen.findAllByText(/forbidden/i)).length).toBeGreaterThan(0)
    expect(drawer.getByText('No reminders configured.')).toBeInTheDocument()
  })

  it.each([
    ['neither permission', [], false, false],
    ['only the create permission', [CAN_ADD], true, false],
    ['only the update permission', [CAN_REMOVE], false, true],
  ])('with %s, offers only what is allowed', async (_name, granted, canAdd, canRemove) => {
    const { drawer } = await openTask([config('c1', '1 day', '08:00:00')], granted)
    await drawer.findByText('1 day before · 08:00')

    expect(drawer.queryByRole('combobox', { name: 'When' }) !== null).toBe(canAdd)
    expect(removeButton(drawer, '1 day before · 08:00') !== null).toBe(canRemove)
  })
})
