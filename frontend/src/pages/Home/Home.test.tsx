import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw/http'
import { PAGE_MAX_LIMIT } from 'task-service-common'
import { describe, expect, it, vi } from 'vitest'

import {
  ada,
  ALL_PERMISSIONS,
  api,
  at,
  bob,
  CAN_COMPLETE,
  CAN_NOTIFY,
  CAN_UPDATE,
  COMPLETED,
  expectCount,
  gate,
  group,
  type Instance,
  instance,
  item,
  manyBefore,
  openHome,
  openMenu,
  PENDING,
  row,
  section,
  setUpHomeTests,
  showEveryone,
  SKIPPED,
  startBackend,
  tile,
  titlesIn,
  unfold,
} from './Home.test.fixtures.ts'

import { HOME_TASK_GROUPS } from '@/constants'
import { renderApp, server } from '@/tests'

setUpHomeTests()

describe('loading and errors', () => {
  it('shows a progress indicator instead of the page while the list loads', async () => {
    const hold = gate()
    startBackend([])
    server.use(
      http.get(api('/v1/task-instances'), async () => {
        await hold.opened
        return HttpResponse.json({ data: [], metadata: { responsePageInfo: { page: 1, total: 0 } } })
      }),
    )
    renderApp('/home', { signedIn: true, permissions: ALL_PERMISSIONS })

    expect((await screen.findAllByRole('progressbar')).length).toBeGreaterThan(0)
    expect(screen.queryByRole('heading', { name: 'Home' })).not.toBeInTheDocument()

    hold.release()
    expect(await screen.findByRole('heading', { name: 'Home' })).toBeInTheDocument()
  })

  it('explains the problem when the list cannot be loaded', async () => {
    startBackend([])
    server.use(http.get(api('/v1/task-instances'), () => new HttpResponse(null, { status: 500 })))
    renderApp('/home', { signedIn: true, permissions: ALL_PERMISSIONS })

    expect(await screen.findByText(/Couldn’t load tasks:/)).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Home' })).not.toBeInTheDocument()
  })

  it('asks only for what it shows: open tasks up to the next seven days, and those completed this week', async () => {
    const { backend } = await openHome([])

    const page = { limit: String(PAGE_MAX_LIMIT), page: '1' }
    const lists = backend.sent('GET', '/v1/task-instances').map(({ search }) => Object.fromEntries(search))
    expect(lists).toHaveLength(2)
    expect(lists).toContainEqual({ ...page, status: PENDING, dueTo: new Date(2026, 2, 19).toISOString() }) // today + 8 days
    expect(lists).toContainEqual({
      ...page,
      status: COMPLETED,
      dueFrom: new Date(2026, 2, 9).toISOString(), // Monday
      dueTo: new Date(2026, 2, 16).toISOString(),
    })
  })

  it.each([
    ['completed', COMPLETED],
    ['skipped', SKIPPED],
  ])("still shows today's task after a long history of %s ones", async (_name, status) => {
    await openHome([...manyBefore(PAGE_MAX_LIMIT + 10, { status }), instance('now', 'Now', at(11))])

    expect(titlesIn('today')).toEqual(['Now'])
  })

  it('shows every open task, however many are overdue', async () => {
    await openHome([...manyBefore(PAGE_MAX_LIMIT + 10), instance('now', 'Now', at(11))])

    await expectCount('over', PAGE_MAX_LIMIT + 10)
    expect(titlesIn('today')).toEqual(['Now'])
  })

  it.each([PENDING, COMPLETED])('explains the problem when only the %s tasks cannot be loaded', async (status) => {
    startBackend([instance('now', 'Now', at(11))])
    server.use(
      http.get(api('/v1/task-instances'), ({ request }) =>
        new URL(request.url).searchParams.get('status') === status
          ? new HttpResponse(null, { status: 500 })
          : undefined,
      ),
    )
    renderApp('/home', { signedIn: true, permissions: ALL_PERMISSIONS })

    expect(await screen.findByText(/Couldn’t load tasks:/)).toBeVisible()
  })

  it('shows an empty message in each open group, and zero counts', async () => {
    await openHome([])

    for (const key of ['over', 'today', 'next'] as const) {
      expect(within(section(key)).getByText(group(key).empty)).toBeInTheDocument()
    }
    for (const { key } of HOME_TASK_GROUPS) await expectCount(key, 0)
  })
})

describe('grouping', () => {
  const week = () => [
    instance('o1', 'Overdue recent', at(10, 9)),
    instance('o2', 'Overdue old', at(1, 9)),
    instance('t1', 'Today evening', at(11, 18)),
    instance('t2', 'Today morning', at(11, 8)),
    instance('n1', 'Tomorrow', at(12)),
    instance('n2', 'In seven days', at(18)),
    instance('x1', 'In eight days', at(19)),
    instance('d1', 'Done Monday', at(9), { status: COMPLETED }),
    instance('d2', 'Done Sunday night', at(15, 23), { status: COMPLETED }),
    instance('x2', 'Done last week', at(8, 23), { status: COMPLETED }),
    instance('x3', 'Done next week', at(16, 0), { status: COMPLETED }),
    instance('s1', 'Skipped today', at(11), { status: SKIPPED }),
  ]

  it('puts each task in its group, oldest first', async () => {
    const { user } = await openHome(week())
    await unfold(user, 'done')

    expect(titlesIn('over')).toEqual(['Overdue old', 'Overdue recent'])
    expect(titlesIn('today')).toEqual(['Today morning', 'Today evening'])
    expect(titlesIn('next')).toEqual(['Tomorrow', 'In seven days'])
    expect(titlesIn('done')).toEqual(['Done Monday', 'Done Sunday night'])
  })

  it('treats a task due earlier today as due today, not overdue', async () => {
    await openHome(week())

    expect(titlesIn('today')).toContain('Today morning')
    expect(titlesIn('over')).not.toContain('Today morning')
  })

  it('leaves out tasks beyond seven days, completed ones from other weeks, and skipped ones', async () => {
    const { user } = await openHome(week())
    await unfold(user, 'done')

    for (const title of ['In eight days', 'Done last week', 'Done next week', 'Skipped today']) {
      expect(screen.queryByText(title)).not.toBeInTheDocument()
    }
  })

  it('counts each group in the summary tiles', async () => {
    await openHome(week())

    for (const { key } of HOME_TASK_GROUPS) await expectCount(key, 2)
  })

  describe('scope', () => {
    const mixed = () => [
      instance('m1', 'Mine', at(11, 9)),
      instance('b1', 'Bobs', at(11, 10), { assignedTo: bob.id, originalAssignedTo: bob.id }),
    ]

    it("shows only the signed-in user's tasks by default", async () => {
      await openHome(mixed())

      expect(titlesIn('today')).toEqual(['Mine'])
      await expectCount('today', 1)
      expect(screen.getByRole('button', { name: ada.name })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByRole('button', { name: 'Everyone' })).toHaveAttribute('aria-pressed', 'false')
    })

    it('falls back to everyone when the signed-in user is not a member', async () => {
      startBackend(mixed())
      server.use(
        http.get(api('/v1/members'), () =>
          HttpResponse.json({ data: [bob], metadata: { responsePageInfo: { page: 1, total: 1 } } }),
        ),
      )
      renderApp('/home', { signedIn: true, permissions: ALL_PERMISSIONS })
      await screen.findByRole('button', { name: bob.name })

      expect(titlesIn('today')).toEqual(['Mine', 'Bobs'])
      expect(screen.getByRole('button', { name: 'Everyone' })).toHaveAttribute('aria-pressed', 'true')
    })

    it('can show everyone', async () => {
      const { user } = await openHome(mixed())

      await showEveryone(user)

      expect(titlesIn('today')).toEqual(['Mine', 'Bobs'])
      expect(screen.getByRole('button', { name: 'Everyone' })).toHaveAttribute('aria-pressed', 'true')
    })

    it('narrows the page, including the counts, to one member', async () => {
      const { user } = await openHome(mixed())

      await user.click(screen.getByRole('button', { name: bob.name }))

      expect(titlesIn('today')).toEqual(['Bobs'])
      await expectCount('today', 1)
    })

    it('keeps the filter when the selected member is clicked again, and can return to everyone', async () => {
      const { user } = await openHome(mixed())
      await user.click(screen.getByRole('button', { name: bob.name }))

      await user.click(screen.getByRole('button', { name: bob.name }))
      expect(titlesIn('today')).toEqual(['Bobs'])

      await showEveryone(user)
      expect(titlesIn('today')).toEqual(['Mine', 'Bobs'])
    })
  })
})

describe('folding and jumping', () => {
  const doneOnly = () => [instance('d1', 'Done Monday', at(9), { status: COMPLETED })]

  it('keeps the done group folded at first, still showing its count', async () => {
    await openHome(doneOnly())

    expect(titlesIn('done')).toEqual([])
    await expectCount('done', 1)
  })

  it('unfolds and folds a group when its heading is clicked', async () => {
    const { user } = await openHome(doneOnly())

    await unfold(user, 'done')
    expect(titlesIn('done')).toEqual(['Done Monday'])

    await unfold(user, 'done')
    expect(titlesIn('done')).toEqual([])
  })

  it('shows the empty message once an empty group is unfolded', async () => {
    const { user } = await openHome([])
    expect(within(section('done')).queryByText(group('done').empty)).not.toBeInTheDocument()

    await unfold(user, 'done')

    expect(within(section('done')).getByText(group('done').empty)).toBeInTheDocument()
  })

  it('unfolds a folded group and scrolls to it when its tile is clicked', async () => {
    const { user } = await openHome(doneOnly())

    await user.click(tile('done'))

    expect(titlesIn('done')).toEqual(['Done Monday'])
    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled())
    const scrolled = vi.mocked(Element.prototype.scrollIntoView)
    expect(scrolled.mock.contexts[0]).toBe(document.getElementById('g-done'))
    expect(scrolled).toHaveBeenCalledWith({ behavior: 'smooth' })
  })

  it('scrolls to a group that is already open without folding it', async () => {
    const { user } = await openHome([instance('t1', 'Today one', at(11))])

    await user.click(tile('today'))

    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled())
    expect(titlesIn('today')).toEqual(['Today one'])
  })
})

describe('a task row', () => {
  it('shows the title, due date and checklist progress', async () => {
    await openHome([
      instance('c1', 'Cleaning', at(10, 9), {
        taskInstanceItems: [item('i1', 'Wipe', true), item('i2', 'Mop'), item('i3', 'Vacuum')],
      }),
      instance('b1', 'Bins', at(11, 9)),
    ])

    expect(within(row('Cleaning')).getByText('2026-03-10')).toBeInTheDocument()
    expect(within(row('Cleaning')).getByText('1/3')).toBeInTheDocument()
    expect(within(row('Bins')).queryByText(/\d+\/\d+/)).not.toBeInTheDocument()
  })

  it('offers a tick box only with the complete permission', async () => {
    await openHome([instance('b1', 'Bins', at(11))], { permissions: [CAN_UPDATE] })

    expect(within(row('Bins')).queryByRole('checkbox')).not.toBeInTheDocument()
  })

  describe('take over', () => {
    const cases: [string, Partial<Instance>, string[], boolean][] = [
      ['a pending task assigned to someone else', { assignedTo: bob.id }, ALL_PERMISSIONS, true],
      ['a pending task already assigned to the user', {}, ALL_PERMISSIONS, false],
      ['a completed task assigned to someone else', { assignedTo: bob.id, status: COMPLETED }, ALL_PERMISSIONS, false],
      ['a task assigned to someone else, without the update permission', { assignedTo: bob.id }, [CAN_COMPLETE], false],
    ]

    it.each(cases)('is offered for %j only when it applies', async (_name, over, granted, offered) => {
      const { user } = await openHome([instance('x1', 'Task', at(9), over)], { permissions: granted })
      await showEveryone(user)
      await unfold(user, 'done')

      expect(row('Task')).toBeInTheDocument() // otherwise a missing button would prove nothing
      if (offered) expect(screen.getByRole('button', { name: 'Take over' })).toBeInTheDocument()
      else expect(screen.queryByRole('button', { name: 'Take over' })).not.toBeInTheDocument()
    })

    it('assigns the task to the user and says so', async () => {
      const { user, backend } = await openHome([
        instance('b1', 'Bobs task', at(11), { assignedTo: bob.id, originalAssignedTo: bob.id }),
      ])
      await showEveryone(user)

      await user.click(screen.getByRole('button', { name: 'Take over' }))

      expect(await screen.findByText('You took over “Bobs task”')).toBeVisible()
      expect(backend.sent('PATCH', '/v1/task-instances/b1')[0].body).toEqual({ assignedTo: ada.id })
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Take over' })).not.toBeInTheDocument())
    })
  })
})

describe('ticking a task', () => {
  const todays = () => [
    instance('b1', 'Bins', at(11, 9)),
    instance('l1', 'Laundry', at(11, 10), { taskInstanceItems: [item('a', 'Wash', true), item('b', 'Dry', true)] }),
    instance('c1', 'Cleaning', at(11, 11), {
      taskInstanceItems: [item('a', 'Wipe', true), item('b', 'Mop'), item('c', 'Vacuum')],
    }),
    instance('d1', 'Dishes', at(11, 12), { taskInstanceItems: [item('a', 'Wash', true), item('b', 'Dry')] }),
  ]
  const tick = (user: Awaited<ReturnType<typeof openHome>>['user'], title: string) =>
    user.click(within(row(title)).getAllByRole('checkbox')[0])

  it.each(['Bins', 'Laundry'])('completes %s straight away when it has nothing left open', async (title) => {
    const { user, backend } = await openHome(todays())

    await tick(user, title)

    expect(await screen.findByText(`Completed “${title}”`)).toBeVisible()
    const id = title === 'Bins' ? 'b1' : 'l1'
    expect(backend.sent('PATCH', `/v1/task-instances/${id}/complete`)[0].body).toEqual({ completeAllItems: false })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('moves the completed task from today to done', async () => {
    const { user } = await openHome(todays())

    await tick(user, 'Bins')

    await expectCount('today', 3)
    await expectCount('done', 1)
  })

  it('asks before completing a task with open items, saying how many', async () => {
    const { user, backend } = await openHome(todays())

    await tick(user, 'Cleaning')

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('2 items aren’t done.')).toBeInTheDocument()
    expect(within(dialog).getByText('Complete them all?')).toBeInTheDocument()
    expect(backend.sent('PATCH', /complete$/)).toHaveLength(0)
  })

  it('uses the singular for one open item', async () => {
    const { user } = await openHome(todays())

    await tick(user, 'Dishes')

    expect(await screen.findByText('1 item isn’t done.')).toBeInTheDocument()
  })

  it('does nothing when the question is cancelled', async () => {
    const { user, backend } = await openHome(todays())
    await tick(user, 'Cleaning')

    await user.click(await screen.findByRole('button', { name: 'Cancel' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(backend.sent('PATCH', /complete$/)).toHaveLength(0)
  })

  it('completes the task and all its items when confirmed', async () => {
    const { user, backend } = await openHome(todays())
    await tick(user, 'Cleaning')

    await user.click(await screen.findByRole('button', { name: 'Complete all' }))

    expect(await screen.findByText('Completed “Cleaning”')).toBeVisible()
    expect(backend.sent('PATCH', '/v1/task-instances/c1/complete')[0].body).toEqual({ completeAllItems: true })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('reopens a completed task', async () => {
    const { user, backend } = await openHome([instance('d1', 'Done Monday', at(9), { status: COMPLETED })])
    await unfold(user, 'done')

    await user.click(within(row('Done Monday')).getByRole('checkbox'))

    await waitFor(() => expect(backend.sent('PATCH', '/v1/task-instances/d1/reopen')).toHaveLength(1))
    await expectCount('today', 0)
    await expectCount('over', 1) // it was due on Monday, so it is overdue again
    await expectCount('done', 0)
  })

  it('can be undone from the confirmation toast', async () => {
    const { user, backend } = await openHome(todays())
    await tick(user, 'Bins')
    await expectCount('done', 1)

    await user.click(await screen.findByRole('button', { name: 'Undo' }))

    await waitFor(() => expect(backend.sent('PATCH', '/v1/task-instances/b1/reopen')).toHaveLength(1))
    await expectCount('done', 0)
    await expectCount('today', 4)
    await waitFor(() => expect(screen.queryByText('Completed “Bins”')).not.toBeInTheDocument())
  })

  it('leaves the task where it was, and reports the failure, when the server refuses', async () => {
    const { user } = await openHome(todays())
    server.use(http.patch(api('/v1/task-instances/:id/complete'), () => new HttpResponse(null, { status: 500 })))

    await tick(user, 'Bins')

    expect(await screen.findByText('Server error - Please try again later')).toBeVisible()
    expect(titlesIn('today')).toContain('Bins')
    await expectCount('done', 0)
    expect(screen.queryByText('Completed “Bins”')).not.toBeInTheDocument()
  })
})

describe('the row menu', () => {
  const pending = () => [instance('b1', 'Bins', at(11, 18))]

  const byPermission: [string, string[], string[]][] = [
    ['all permissions', ALL_PERMISSIONS, ['Skip', 'Reschedule +1 day', 'Send reminder', 'Open details']],
    ['no permissions', [], ['Open details']],
    ['only complete', [CAN_COMPLETE], ['Skip', 'Open details']],
    ['only update', [CAN_UPDATE], ['Reschedule +1 day', 'Open details']],
    ['only notify', [CAN_NOTIFY], ['Send reminder', 'Open details']],
  ]

  it.each(byPermission)('offers the right actions for a pending task with %s', async (_name, granted, expected) => {
    const { user } = await openHome(pending(), { permissions: granted })

    await openMenu(user, 'Bins')

    expect((await screen.findAllByRole('menuitem')).map((entry) => entry.textContent)).toEqual(expected)
  })

  it('offers only details for a completed task', async () => {
    const { user } = await openHome([instance('d1', 'Done Monday', at(9), { status: COMPLETED })])
    await unfold(user, 'done')

    await openMenu(user, 'Done Monday')

    expect((await screen.findAllByRole('menuitem')).map((entry) => entry.textContent)).toEqual(['Open details'])
  })

  it.each([
    ['overdue', at(6), true],
    ['due earlier today', at(11, 0), true],
    ['due at the end of today', new Date(2026, 2, 11, 23, 59).toISOString(), true],
    ['due at the start of tomorrow', at(12, 0), false],
    ['due later this week', at(14), false],
  ])('for a task %s, offers to reschedule by a day only when it applies', async (_name, dueDate, offered) => {
    const { user } = await openHome([instance('b1', 'Bins', dueDate)])

    await openMenu(user, 'Bins')
    await screen.findByRole('menuitem', { name: 'Open details' })

    expect(screen.queryByRole('menuitem', { name: 'Reschedule +1 day' }) !== null).toBe(offered)
  })

  it('skips a task, announces it, and removes it from the page', async () => {
    const { user, backend } = await openHome(pending())
    await openMenu(user, 'Bins')

    await user.click(await screen.findByRole('menuitem', { name: 'Skip' }))

    expect(await screen.findByText('Skipped “Bins”')).toBeVisible()
    expect(backend.sent('PATCH', '/v1/task-instances/b1/skip')).toHaveLength(1)
    await expectCount('today', 0)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it.each([
    ['due today', 'today', at(11, 18)],
    ['five days overdue', 'over', at(6, 18)],
  ] as const)('moves a task %s to tomorrow, at the same time, and says to when', async (_name, from, dueDate) => {
    const { user, backend } = await openHome([instance('b1', 'Bins', dueDate)])
    await openMenu(user, 'Bins')

    await user.click(await screen.findByRole('menuitem', { name: 'Reschedule +1 day' }))

    expect(await screen.findByText('Rescheduled to 2026-03-12 18:00')).toBeVisible()
    expect(backend.sent('PATCH', '/v1/task-instances/b1')[0].body).toEqual({ dueDate: at(12, 18) })
    await expectCount(from, 0)
    await expectCount('next', 1)
  })

  it('sends a reminder to the assignee', async () => {
    const { user, backend } = await openHome([instance('b1', 'Bobs task', at(11), { assignedTo: bob.id })])
    await showEveryone(user)
    await openMenu(user, 'Bobs task')

    await user.click(await screen.findByRole('menuitem', { name: 'Send reminder' }))

    expect(await screen.findByText('Reminder sent to Bob Builder')).toBeVisible()
    expect(backend.sent('POST', '/v1/task-instances/b1/notify')[0].body).toEqual({})
  })

  it('opens the details', async () => {
    const { user } = await openHome(pending())
    await openMenu(user, 'Bins')

    await user.click(await screen.findByRole('menuitem', { name: 'Open details' }))

    expect(await screen.findByRole('heading', { name: 'Bins' })).toBeInTheDocument()
  })
})

describe('a row checklist', () => {
  const cleaning = () => [
    instance('c1', 'Cleaning', at(11), {
      taskInstanceItems: [item('a', 'Wipe', true), item('b', 'Mop'), item('c', 'Vacuum')],
    }),
  ]
  // The first checkbox in a row is the tick box. The rest belong to the checklist.
  const itemBoxes = () => within(row('Cleaning')).getAllByRole('checkbox').slice(1)

  it('is hidden until expanded, and hides again when collapsed', async () => {
    const { user } = await openHome(cleaning())
    expect(within(row('Cleaning')).getAllByRole('checkbox')).toHaveLength(1)

    await user.click(within(row('Cleaning')).getByRole('button', { name: 'Toggle checklist' }))
    expect(itemBoxes()).toHaveLength(3)
    expect(itemBoxes().map((box) => (box as HTMLInputElement).checked)).toEqual([true, false, false])

    await user.click(within(row('Cleaning')).getByRole('button', { name: 'Toggle checklist' }))
    await waitFor(() => expect(within(row('Cleaning')).getAllByRole('checkbox')).toHaveLength(1))
  })

  it('completes an item, and updates the progress', async () => {
    const { user, backend } = await openHome(cleaning())
    await user.click(within(row('Cleaning')).getByRole('button', { name: 'Toggle checklist' }))

    await user.click(itemBoxes()[1])

    await waitFor(() => expect(backend.sent('PATCH', '/v1/task-instances/c1/items/b/complete')).toHaveLength(1))
    expect(await within(row('Cleaning')).findByText('2/3')).toBeInTheDocument()
  })

  it('reopens a completed item', async () => {
    const { user, backend } = await openHome(cleaning())
    await user.click(within(row('Cleaning')).getByRole('button', { name: 'Toggle checklist' }))

    await user.click(itemBoxes()[0])

    await waitFor(() => expect(backend.sent('PATCH', '/v1/task-instances/c1/items/a/reopen')).toHaveLength(1))
    expect(await within(row('Cleaning')).findByText('0/3')).toBeInTheDocument()
  })

  it('announces the whole task as done, with an undo, when the last item is ticked', async () => {
    const { user, backend } = await openHome([
      instance('c1', 'Cleaning', at(11), { taskInstanceItems: [item('a', 'Wipe', true), item('b', 'Mop')] }),
    ])
    await user.click(within(row('Cleaning')).getByRole('button', { name: 'Toggle checklist' }))

    await user.click(itemBoxes()[1])

    expect(await screen.findByText('All items done. Completed “Cleaning”')).toBeVisible()
    await expectCount('done', 1)

    await user.click(screen.getByRole('button', { name: 'Undo' }))

    await waitFor(() => expect(backend.sent('PATCH', '/v1/task-instances/c1/reopen')).toHaveLength(1))
    await expectCount('done', 0)
  })

  it('stays quiet when other items are still open', async () => {
    const { user } = await openHome(cleaning())
    await user.click(within(row('Cleaning')).getByRole('button', { name: 'Toggle checklist' }))

    await user.click(itemBoxes()[1])

    await within(row('Cleaning')).findByText('2/3')
    expect(screen.queryByText(/All items done/)).not.toBeInTheDocument()
  })
})

describe('the toast', () => {
  const skipBins = async () => {
    const home = await openHome([instance('b1', 'Bins', at(11, 18))])
    await openMenu(home.user, 'Bins')
    await home.user.click(await screen.findByRole('menuitem', { name: 'Skip' }))
    await screen.findByText('Skipped “Bins”')
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    return home
  }

  it('can be dismissed with Escape', async () => {
    const { user } = await skipBins()

    await user.keyboard('{Escape}')

    await waitFor(() => expect(screen.queryByText('Skipped “Bins”')).not.toBeInTheDocument())
  })

  it('stays, with its undo, when the user clicks elsewhere', async () => {
    const { user } = await skipBins()

    await user.click(screen.getByRole('heading', { name: 'Home' }))

    expect(screen.getByText('Skipped “Bins”')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument()
  })
})
