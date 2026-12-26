import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw/http'
import { PAGE_DEFAULT_LIMIT } from 'task-service-common'
import { describe, expect, it } from 'vitest'

import {
  ada,
  api,
  at,
  bob,
  CAN_COMPLETE,
  CAN_UPDATE,
  COMPLETED,
  expectCount,
  gate,
  type Instance,
  instance,
  item,
  openHome,
  setUpHomeTests,
  unfold,
} from './Home.test.fixtures.ts'

import { server } from '@/tests'

setUpHomeTests()

describe('the details drawer', () => {
  const drawer = () => document.querySelector('.MuiDrawer-paper') as HTMLElement
  const inDrawer = () => within(drawer())

  // A task with a checklist, a history of changes, and a different original due date and assignee.
  const bins = () =>
    instance('b1', 'Bins', at(11, 18), {
      originalDueDate: at(10, 18),
      originalAssignedTo: bob.id,
      notes: 'Bring gloves',
      task: { title: 'Bins', priority: 'high', recurrence: 7 },
      taskInstanceItems: [item('a', 'Sort', true), item('b', 'Carry'), item('c', 'Hose')],
    })
  const binsDetail = {
    b1: {
      previousInstances: [
        { id: 'p1', status: 'completed', completedBy: bob.id, assignedTo: ada.id, dueDate: at(4), completedAt: at(5) },
      ],
      history: [
        { action: 'UPDATE', changedByUser: 'ada', changedAt: at(10) },
        { action: 'INSERT', changedByUser: 'system', changedAt: at(1) },
      ],
    },
  }
  // A task with no checklist, so completing it from the drawer does not ask a question first.
  const plain = (over: Partial<Instance> = {}) =>
    instance('p1', 'Plain', at(11, 18), { task: { title: 'Plain', priority: 'medium', recurrence: 7 }, ...over })

  const openDrawerFor = async (title: string, instances: Instance[], options: Parameters<typeof openHome>[1] = {}) => {
    const home = await openHome(instances, options)
    await home.user.click(screen.getByRole('button', { name: title }))
    await screen.findByRole('heading', { name: title })
    return home
  }
  const closeDrawer = async (user: Awaited<ReturnType<typeof openHome>>['user'], title: string) => {
    await user.click(inDrawer().getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('heading', { name: title })).not.toBeInTheDocument())
  }

  describe('loading', () => {
    it('opens from the task title and loads the full detail', async () => {
      const { backend } = await openDrawerFor('Bins', [bins()], { detail: binsDetail })

      await waitFor(() => expect(backend.sent('GET', '/v1/task-instances/b1')).toHaveLength(1))
      const { search } = backend.sent('GET', '/v1/task-instances/b1')[0]
      expect(search.get('includeItems')).toBe('true')
      expect(search.get('includeHistory')).toBe('true')
      expect(search.get('includePrevInstances')).toBe('true')
      expect(search.get('historyPage')).toBe('1')
      expect(search.get('historyLimit')).toBe(String(PAGE_DEFAULT_LIMIT))
    })

    it('shows what the list already knows while the detail is still loading', async () => {
      const hold = gate()
      const home = await openHome([bins()], { detail: binsDetail })
      server.use(
        http.get(api('/v1/task-instances/b1'), async () => {
          await hold.opened
          return HttpResponse.json({
            data: [{ ...bins(), ...binsDetail.b1 }],
            metadata: { responsePageInfo: { page: 1, total: 1 } },
          })
        }),
      )

      await home.user.click(screen.getByRole('button', { name: 'Bins' }))

      expect(await screen.findByRole('heading', { name: 'Bins' })).toBeInTheDocument()
      expect(inDrawer().getByPlaceholderText('Add a note…')).toHaveValue('Bring gloves')
      expect(inDrawer().queryByRole('table', { name: 'Task instances' })).not.toBeInTheDocument()

      hold.release()
      expect(await inDrawer().findByRole('table', { name: 'Task instances' })).toBeInTheDocument()
    })

    it('shows that it is loading, and then the problem, when the task is in neither the list nor the detail', async () => {
      const hold = gate()
      const { user } = await openHome([plain()])
      server.use(
        http.get(api('/v1/task-instances/p1'), async () => {
          await hold.opened
          return new HttpResponse(null, { status: 500 })
        }),
      )
      await user.click(screen.getByRole('button', { name: 'Plain' }))
      await screen.findByRole('heading', { name: 'Plain' })

      // The list is refreshed after an action, and no longer has the task
      server.use(
        http.get(api('/v1/task-instances'), () =>
          HttpResponse.json({ data: [], metadata: { responsePageInfo: { page: 1, total: 0 } } }),
        ),
      )
      await user.click(inDrawer().getByRole('button', { name: 'Skip' }))

      await waitFor(() => expect(screen.queryByRole('heading', { name: 'Plain' })).not.toBeInTheDocument())
      expect(inDrawer().getByRole('progressbar')).toBeInTheDocument()

      hold.release()
      expect(await inDrawer().findByText('Couldn’t load this task.')).toBeInTheDocument()
    })

    // Such a task leaves the page, as it was not due this week, but the drawer is still about it
    it.each([
      ['Complete', 'completed'],
      ['Skip', 'skipped'],
    ])('keeps showing an old overdue task after %s, and can reopen it', async (action, status) => {
      const { user } = await openHome([instance('o1', 'Old', at(2))])
      await user.click(screen.getByRole('button', { name: 'Old' }))
      await inDrawer().findByText(/^pending$/i)

      await user.click(inDrawer().getByRole('button', { name: action }))
      if (action === 'Complete') {
        await user.click(
          within(document.querySelector('.MuiPopover-paper') as HTMLElement).getByRole('button', { name: action }),
        )
      }
      expect(await inDrawer().findByText(new RegExp(`^${status}$`, 'i'))).toBeInTheDocument()
      await expectCount('over', 0)
      await expectCount('done', 0)

      await user.click(inDrawer().getByRole('button', { name: 'Reopen' }))
      expect(await inDrawer().findByText(/^pending$/i)).toBeInTheDocument()
      await expectCount('over', 1)
    })

    it('can be closed', async () => {
      const { user } = await openDrawerFor('Bins', [bins()])

      await closeDrawer(user, 'Bins')
    })
  })

  describe('summary', () => {
    it('shows the status, due date, recurrence and where the task was rescheduled or reassigned from', async () => {
      await openDrawerFor('Bins', [bins()], { detail: binsDetail })

      expect(inDrawer().getByText('pending')).toBeInTheDocument()
      expect(inDrawer().getByText('2026-03-11')).toBeInTheDocument()
      expect(inDrawer().getByText('Every 7 day(s)')).toBeInTheDocument()
      expect(inDrawer().getByText('Rescheduled from 2026-03-10 18:00')).toBeInTheDocument()
      expect(inDrawer().getByText('Reassigned from Bob Builder')).toBeInTheDocument()
    })

    it('shows no recurrence or change markers for a plain one-off task', async () => {
      await openDrawerFor('Once', [instance('o1', 'Once', at(11))])

      expect(inDrawer().queryByText(/Every \d+ day/)).not.toBeInTheDocument()
      expect(inDrawer().queryByText('0')).not.toBeInTheDocument() // a recurrence of 0 must not be printed
      expect(inDrawer().queryByText(/Rescheduled from|Reassigned from/)).not.toBeInTheDocument()
    })

    it('lists previous instances with who did them and when', async () => {
      await openDrawerFor('Bins', [bins()], { detail: binsDetail })

      const table = await inDrawer().findByRole('table', { name: 'Task instances' })
      const cells = within(table).getAllByRole('cell')
      expect(cells.map((cell) => cell.textContent)).toEqual([
        'Ada LovelaceCompleted by Bob Builder',
        'COMPLETED',
        '2026-03-04',
        '2026-03-05',
      ])
    })

    it('says so when there are no previous instances', async () => {
      await openDrawerFor('Plain', [plain()])

      expect(inDrawer().getByText('No previous instances')).toBeInTheDocument()
    })

    it('shows the history, newest first, to users who may audit', async () => {
      await openDrawerFor('Bins', [bins()], { detail: binsDetail })

      expect(await inDrawer().findByText('Record updated · by ada · 2026-03-10')).toBeInTheDocument()
      expect(inDrawer().getByText('Record created · by system · 2026-03-01')).toBeInTheDocument()
      expect(inDrawer().getByText('1–2 of 2')).toBeInTheDocument()
      expect(inDrawer().getByText('History (newest first)')).toBeInTheDocument()
    })

    it('says so when there is no history', async () => {
      await openDrawerFor('Plain', [plain()])

      expect(await inDrawer().findByText('No history')).toBeInTheDocument()
    })

    it('hides the history from users who may not audit', async () => {
      await openDrawerFor('Bins', [bins()], { detail: binsDetail, permissions: [CAN_COMPLETE, CAN_UPDATE] })
      await inDrawer().findByRole('table', { name: 'Task instances' })

      expect(inDrawer().queryByText('History (newest first)')).not.toBeInTheDocument()
      expect(inDrawer().queryByText(/Record (created|updated)/)).not.toBeInTheDocument()
    })
  })

  describe('what each permission allows', () => {
    const buttons = () =>
      within(drawer())
        .queryAllByRole('button')
        .map((button) => button.textContent)
    const actionsShown = () =>
      buttons().filter((name) => ['Complete', 'Skip', 'Reopen', 'Reschedule', 'Send reminder'].includes(name ?? ''))

    // Every combination of permission and status is covered in TaskInstanceActionBar.test.tsx
    it('offers every action for a pending task with every permission', async () => {
      await openDrawerFor('Plain', [plain()])

      expect(actionsShown()).toEqual(['Complete', 'Skip', 'Reschedule', 'Send reminder'])
    })

    it('is read-only without any permission: no actions, and the notes and assignee are locked', async () => {
      await openDrawerFor('Plain', [plain()], { permissions: [] })

      expect(inDrawer().getByText('Read-only')).toBeInTheDocument()
      expect(actionsShown()).toEqual([])
      expect(inDrawer().getByPlaceholderText('Add a note…')).toBeDisabled()
      expect(inDrawer().getByRole('combobox')).toHaveAttribute('aria-disabled', 'true')
    })
  })

  describe('assignee', () => {
    it('reassigns the task and says so', async () => {
      const { user, backend } = await openDrawerFor('Plain', [plain()])

      await user.click(inDrawer().getByRole('combobox'))
      await user.click(await screen.findByRole('option', { name: bob.name }))

      expect(await screen.findByText('Reassigned to Bob Builder')).toBeVisible()
      expect(backend.sent('PATCH', '/v1/task-instances/p1')[0].body).toEqual({ assignedTo: bob.id })
      await waitFor(() => expect(inDrawer().getByRole('combobox')).toHaveTextContent('Bob Builder'))
    })
  })

  describe('notes', () => {
    const notesBox = () => inDrawer().getByPlaceholderText('Add a note…')

    it('starts with the saved notes', async () => {
      await openDrawerFor('Bins', [bins()])

      expect(notesBox()).toHaveValue('Bring gloves')
    })

    it('saves an edited note when the field loses focus', async () => {
      const { user, backend } = await openDrawerFor('Bins', [bins()])

      await user.click(notesBox())
      await user.clear(notesBox())
      await user.type(notesBox(), 'Bring gloves and a mop')
      expect(backend.sent('PATCH', '/v1/task-instances/b1')).toHaveLength(0) // not while typing
      await user.tab()

      await waitFor(() => expect(backend.sent('PATCH', '/v1/task-instances/b1')).toHaveLength(1))
      expect(backend.sent('PATCH', '/v1/task-instances/b1')[0].body).toEqual({ notes: 'Bring gloves and a mop' })
    })

    it('saves nothing when the note was not changed', async () => {
      const { user, backend } = await openDrawerFor('Bins', [bins()])

      await user.click(notesBox())
      await user.tab()

      expect(backend.sent('PATCH', '/v1/task-instances/b1')).toHaveLength(0)
    })

    it('starts from the next task’s notes, not the previous one’s, when another task is opened', async () => {
      const { user } = await openDrawerFor('Bins', [bins(), plain({ notes: 'Plain note' })])
      await closeDrawer(user, 'Bins')

      await user.click(screen.getByRole('button', { name: 'Plain' }))
      await screen.findByRole('heading', { name: 'Plain' })

      expect(notesBox()).toHaveValue('Plain note')
    })
  })

  describe('checklist', () => {
    it('shows progress and toggles items', async () => {
      const { user, backend } = await openDrawerFor('Bins', [bins()])
      expect(inDrawer().getByText('Checklist (1/3)')).toBeInTheDocument()

      await user.click(inDrawer().getAllByRole('checkbox')[1])

      await waitFor(() => expect(backend.sent('PATCH', '/v1/task-instances/b1/items/b/complete')).toHaveLength(1))
      expect(await inDrawer().findByText('Checklist (2/3)')).toBeInTheDocument()
    })

    it('is absent for a task with no checklist', async () => {
      await openDrawerFor('Plain', [plain()])

      expect(inDrawer().queryByText(/^Checklist \(/)).not.toBeInTheDocument()
    })
  })

  describe('skip, reopen and remind', () => {
    it('skips the task', async () => {
      const { user, backend } = await openDrawerFor('Plain', [plain()])

      await user.click(inDrawer().getByRole('button', { name: 'Skip' }))

      expect(await screen.findByText('Skipped “Plain”')).toBeVisible()
      expect(backend.sent('PATCH', '/v1/task-instances/p1/skip')).toHaveLength(1)
      await expectCount('today', 0)
    })

    it('reopens a completed task', async () => {
      const home = await openHome([plain({ status: COMPLETED, dueDate: at(9), originalDueDate: at(9) })])
      await unfold(home.user, 'done')
      await home.user.click(screen.getByRole('button', { name: 'Plain' }))
      await screen.findByRole('heading', { name: 'Plain' })

      await home.user.click(inDrawer().getByRole('button', { name: 'Reopen' }))

      await waitFor(() => expect(home.backend.sent('PATCH', '/v1/task-instances/p1/reopen')).toHaveLength(1))
      expect(await inDrawer().findByRole('button', { name: 'Complete' })).toBeInTheDocument()
    })

    it('sends a reminder to the assignee', async () => {
      const { user, backend } = await openDrawerFor('Plain', [plain()])

      await user.click(inDrawer().getByRole('button', { name: 'Send reminder' }))

      expect(await screen.findByText('Reminder sent to Ada Lovelace')).toBeVisible()
      expect(backend.sent('POST', '/v1/task-instances/p1/notify')).toHaveLength(1)
    })
  })

  // The limits on the dates are covered in TaskInstanceActionBar.test.tsx
  describe('completing and rescheduling with a date', () => {
    const popover = () => document.querySelector('.MuiPopover-paper') as HTMLElement
    const dateField = (value: string) => within(popover()).getByDisplayValue(value)
    const pickDate = (value: string, from: string) => fireEvent.change(dateField(from), { target: { value } })
    const confirm = (name: 'Complete' | 'Reschedule') => within(popover()).getByRole('button', { name })

    it('proposes today, completes the task, and then offers to reopen it', async () => {
      const { user, backend } = await openDrawerFor('Plain', [plain()])

      await user.click(inDrawer().getByRole('button', { name: 'Complete' }))
      expect(dateField('2026-03-11')).toBeInTheDocument()
      await user.click(confirm('Complete'))

      expect(await screen.findByText('Completed “Plain”')).toBeVisible()
      expect(backend.sent('PATCH', '/v1/task-instances/p1/complete')).toHaveLength(1)
      await waitFor(() => expect(document.querySelector('.MuiPopover-paper')).not.toBeInTheDocument())
      expect(await inDrawer().findByRole('button', { name: 'Reopen' })).toBeInTheDocument()
    })

    it('asks about open items before completing a task that has some', async () => {
      const { user, backend } = await openDrawerFor('Bins', [bins()])

      await user.click(inDrawer().getByRole('button', { name: 'Complete' }))
      await user.click(confirm('Complete'))

      expect(await screen.findByText('2 items aren’t done.')).toBeInTheDocument()
      expect(backend.sent('PATCH', /complete$/)).toHaveLength(0)
    })

    it('sends the completion date that was picked', async () => {
      const { user, backend } = await openDrawerFor('Plain', [plain()])
      await user.click(inDrawer().getByRole('button', { name: 'Complete' }))

      pickDate('2026-03-09', '2026-03-11')
      await user.click(confirm('Complete'))

      await waitFor(() => expect(backend.sent('PATCH', '/v1/task-instances/p1/complete')).toHaveLength(1))
      expect(backend.sent('PATCH', '/v1/task-instances/p1/complete')[0].body).toMatchObject({ completedAt: at(9, 0) })
    })

    it('proposes tomorrow for a reschedule, and moves the task', async () => {
      const { user, backend } = await openDrawerFor('Plain', [plain()])

      await user.click(inDrawer().getByRole('button', { name: 'Reschedule' }))
      expect(dateField('2026-03-12')).toBeInTheDocument()
      await user.click(confirm('Reschedule'))

      await waitFor(() => expect(backend.sent('PATCH', '/v1/task-instances/p1')).toHaveLength(1))
      await waitFor(() => expect(document.querySelector('.MuiPopover-paper')).not.toBeInTheDocument())
    })

    it('reschedules to the date that was picked, keeping the time of day, and says so', async () => {
      const { user, backend } = await openDrawerFor('Plain', [plain()])
      await user.click(inDrawer().getByRole('button', { name: 'Reschedule' }))

      pickDate('2026-03-14', '2026-03-12')
      await user.click(confirm('Reschedule'))

      await waitFor(() => expect(backend.sent('PATCH', '/v1/task-instances/p1')).toHaveLength(1))
      expect(backend.sent('PATCH', '/v1/task-instances/p1')[0].body).toEqual({ dueDate: at(14, 18) })
      expect(await screen.findByText('Rescheduled to 2026-03-14 18:00')).toBeVisible()
    })
  })
})

describe('when an action in the drawer fails', () => {
  it('reports the failure and leaves the task as it was', async () => {
    const home = await openHome([instance('p1', 'Plain', at(11, 18))])
    server.use(http.patch(api('/v1/task-instances/:id/skip'), () => new HttpResponse(null, { status: 500 })))
    await home.user.click(screen.getByRole('button', { name: 'Plain' }))
    await screen.findByRole('heading', { name: 'Plain' })

    await home.user.click(
      within(document.querySelector('.MuiDrawer-paper') as HTMLElement).getByRole('button', { name: 'Skip' }),
    )

    expect(await screen.findByText('Server error - Please try again later')).toBeVisible()
    expect(screen.queryByText('Skipped “Plain”')).not.toBeInTheDocument()
  })
})
