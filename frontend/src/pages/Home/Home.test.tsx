import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw/http'
import { PAGE_DEFAULT_LIMIT, PAGE_MAX_LIMIT, permissions, TaskInstanceStatusSchema } from 'task-service-common'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { BASE_URL, HOME_TASK_GROUPS } from '@/constants'
import { renderApp, resetApp, server } from '@/tests'
import type { GroupKey } from '@/types'

// The home page is rendered inside the real app (router, auth, members, header, toasts) against a small in-memory
// backend, so completing, skipping or rescheduling a task changes what the next list request returns.
//
// "Today" is fixed to Wednesday 11 March 2026, noon, local time. Dates are built with the local-time constructor, so the
// tests do not depend on the machine's timezone.

const NOW = new Date(2026, 2, 11, 12, 0)
const at = (day: number, hour = 10) => new Date(2026, 2, day, hour, 0).toISOString()

const { complete: CAN_COMPLETE, update: CAN_UPDATE, notify: CAN_NOTIFY, audit: CAN_AUDIT } = permissions.taskInstances
const ALL_PERMISSIONS = [CAN_COMPLETE, CAN_UPDATE, CAN_NOTIFY, CAN_AUDIT]

const PENDING = TaskInstanceStatusSchema.enum.pending
const COMPLETED = TaskInstanceStatusSchema.enum.completed
const SKIPPED = 'skipped'

const origin = window.location.origin
const api = (path: string) => `${origin}${BASE_URL}${path}`

const ada = { id: '7', name: 'Ada Lovelace', email: 'ada@example.com' } // the signed-in user
const bob = { id: '8', name: 'Bob Builder', email: 'bob@example.com' }

interface Item {
  id: string
  title: string
  isCompleted: boolean
}

interface Instance {
  id: string
  status: string
  dueDate: string
  originalDueDate: string
  assignedTo: string
  originalAssignedTo: string
  notes: string
  completedAt: string | null
  task: { title: string; priority: string; recurrence: number }
  taskInstanceItems: Item[]
  previousInstances: unknown[]
  history: unknown[]
}

const instance = (id: string, title: string, dueDate: string, over: Partial<Instance> = {}): Instance => ({
  id,
  status: PENDING,
  dueDate,
  originalDueDate: dueDate,
  assignedTo: ada.id,
  originalAssignedTo: ada.id,
  notes: '',
  completedAt: null,
  task: { title, priority: 'medium', recurrence: 0 },
  taskInstanceItems: [],
  previousInstances: [],
  history: [],
  ...over,
})

const item = (id: string, title: string, isCompleted = false): Item => ({ id, title, isCompleted })

interface Recorded {
  method: string
  path: string
  search: URLSearchParams
  body: unknown
}

const startBackend = (initial: Instance[], { detail = {} }: { detail?: Record<string, Partial<Instance>> } = {}) => {
  const instances: Instance[] = JSON.parse(JSON.stringify(initial))
  const requests: Recorded[] = []
  const find = (id: unknown) => instances.find((i) => i.id === id)
  const respond = (data: unknown[]) =>
    HttpResponse.json({ data, metadata: { responsePageInfo: { page: 1, limit: PAGE_MAX_LIMIT, total: data.length } } })
  const track = async (request: Request) => {
    const url = new URL(request.url)
    const text = await request.clone().text()
    requests.push({
      method: request.method,
      path: url.pathname.slice(BASE_URL.length),
      search: url.searchParams,
      body: text ? JSON.parse(text) : undefined,
    })
    return (text ? JSON.parse(text) : {}) as Record<string, unknown>
  }
  const base = '/v1/task-instances'

  server.use(
    http.get(api('/v1/members'), () => respond([ada, bob])),
    http.get(api(base), async ({ request }) => {
      await track(request)
      return respond(instances)
    }),
    http.get(api(`${base}/:id`), async ({ request, params }) => {
      await track(request)
      return respond([{ ...find(params.id), ...detail[String(params.id)] }])
    }),
    http.patch(api(`${base}/:id/complete`), async ({ request, params }) => {
      const body = await track(request)
      const target = find(params.id)!
      target.status = COMPLETED
      target.completedAt = new Date().toISOString()
      if (body.completeAllItems) target.taskInstanceItems.forEach((i) => (i.isCompleted = true))
      return respond([target])
    }),
    http.patch(api(`${base}/:id/skip`), async ({ request, params }) => {
      await track(request)
      const target = find(params.id)!
      target.status = SKIPPED
      return respond([target])
    }),
    http.patch(api(`${base}/:id/reopen`), async ({ request, params }) => {
      await track(request)
      const target = find(params.id)!
      target.status = PENDING
      target.completedAt = null
      return respond([target])
    }),
    http.patch(api(`${base}/:id`), async ({ request, params }) => {
      const body = await track(request)
      const target = find(params.id)!
      if (typeof body.dueDate === 'string') target.dueDate = body.dueDate
      if (typeof body.assignedTo === 'string') target.assignedTo = body.assignedTo
      if (typeof body.notes === 'string') target.notes = body.notes
      return respond([target])
    }),
    http.post(api(`${base}/:id/notify`), async ({ request, params }) => {
      await track(request)
      return respond([find(params.id)])
    }),
    // Finishing the last open item completes the instance, as the server does.
    http.patch(api(`${base}/:id/items/:itemId/complete`), async ({ request, params }) => {
      await track(request)
      const target = find(params.id)!
      target.taskInstanceItems.find((i) => i.id === params.itemId)!.isCompleted = true
      if (target.taskInstanceItems.every((i) => i.isCompleted)) target.status = COMPLETED
      return respond([target])
    }),
    http.patch(api(`${base}/:id/items/:itemId/reopen`), async ({ request, params }) => {
      await track(request)
      const target = find(params.id)!
      target.taskInstanceItems.find((i) => i.id === params.itemId)!.isCompleted = false
      return respond([target])
    }),
  )

  const sent = (method: string, path: string | RegExp) =>
    requests.filter((r) => r.method === method && (typeof path === 'string' ? r.path === path : path.test(r.path)))

  return { instances, requests, sent }
}

/** The page opens on the user's own tasks, so tests about someone else's task have to widen it first. */
const showEveryone = (user: { click: (element: Element) => Promise<void> }) =>
  user.click(screen.getByRole('button', { name: 'Everyone' }))

const openHome = async (
  instances: Instance[],
  {
    permissions: granted = ALL_PERMISSIONS,
    detail,
  }: { permissions?: string[]; detail?: Record<string, Partial<Instance>> } = {},
) => {
  const backend = startBackend(instances, detail === undefined ? {} : { detail })
  const rendered = renderApp('/home', { signedIn: true, permissions: granted })
  await screen.findByRole('heading', { name: 'Home' })
  await screen.findByRole('button', { name: bob.name }) // the members have loaded
  return { backend, ...rendered }
}

// ----- page helpers -----

const group = (key: GroupKey) => HOME_TASK_GROUPS.find((g) => g.key === key)!
const section = (key: GroupKey) => document.getElementById(`g-${key}`)!.parentElement as HTMLElement
const tile = (key: GroupKey) =>
  screen.getByRole('button', { name: new RegExp(`^\\d+\\s*${group(key).label}$`), hidden: true }) // hidden: a modal drawer hides the page
const expectCount = async (key: GroupKey, count: number) =>
  waitFor(() => expect(tile(key)).toHaveTextContent(new RegExp(`^${count}\\s*${group(key).label}$`)))
const titlesIn = (key: GroupKey) =>
  Array.from(section(key).querySelectorAll('button.MuiLink-root')).map((link) => link.textContent)
const row = (title: string) => screen.getByRole('button', { name: title }).closest('.MuiPaper-root') as HTMLElement
const unfold = async (user: Awaited<ReturnType<typeof openHome>>['user'], key: GroupKey) => {
  await user.click(document.getElementById(`g-${key}`)!)
}
const openMenu = async (user: Awaited<ReturnType<typeof openHome>>['user'], title: string) => {
  await user.click(within(row(title)).getByRole('button', { name: 'More actions' }))
}
const gate = () => {
  let release!: () => void
  const opened = new Promise<void>((resolve) => (release = resolve))
  return { opened, release }
}

beforeEach(() => {
  resetApp()
  vi.useFakeTimers({ toFake: ['Date'] }) // only the clock; timers must stay real for MUI, MSW and user-event
  vi.setSystemTime(NOW)
  vi.spyOn(console, 'log').mockImplementation(() => {}) // the API client logs every failed request
  Element.prototype.scrollIntoView = vi.fn() // jsdom has no layout, and the page scrolls to a group
})

afterEach(() => {
  vi.useRealTimers()
  // @ts-expect-error restoring jsdom's default of not implementing scrollIntoView
  delete Element.prototype.scrollIntoView
})

// ============================================================================================================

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

  it('asks for everything due before the end of the next seven days', async () => {
    const { backend } = await openHome([])

    const [list] = backend.sent('GET', '/v1/task-instances')
    expect(list.search.get('dueTo')).toBe(new Date(2026, 2, 19).toISOString()) // start of today + 8 days
    expect(list.search.get('page')).toBe('1')
    expect(list.search.get('limit')).toBe(String(PAGE_MAX_LIMIT))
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

  it('offers only reschedule and details for a completed task', async () => {
    const { user } = await openHome([instance('d1', 'Done Monday', at(9), { status: COMPLETED })])
    await unfold(user, 'done')

    await openMenu(user, 'Done Monday')

    expect((await screen.findAllByRole('menuitem')).map((entry) => entry.textContent)).toEqual([
      'Reschedule +1 day',
      'Open details',
    ])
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

  it('moves a task to tomorrow and says to when', async () => {
    const { user, backend } = await openHome(pending())
    await openMenu(user, 'Bins')

    await user.click(await screen.findByRole('menuitem', { name: 'Reschedule +1 day' }))

    expect(await screen.findByText('Rescheduled to 2026-03-12 18:00')).toBeVisible()
    expect(backend.sent('PATCH', '/v1/task-instances/b1')[0].body).toEqual({ dueDate: at(12, 18) })
    await expectCount('today', 0)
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

// ============================================================================================================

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
      expect(inDrawer().queryByText(/COMPLETED · /)).not.toBeInTheDocument()

      hold.release()
      expect(await inDrawer().findByText(/COMPLETED · /)).toBeInTheDocument()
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
      expect(inDrawer().queryByText(/Rescheduled from|Reassigned from/)).not.toBeInTheDocument()
    })

    it('lists previous instances with who did them and when', async () => {
      await openDrawerFor('Bins', [bins()], { detail: binsDetail })

      expect(await inDrawer().findByText('COMPLETED · Bob Builder · 2026-03-04 · 2026-03-05')).toBeInTheDocument()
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
      await inDrawer().findByText(/COMPLETED · /)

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

    const cases: [string, string, string[], string[]][] = [
      [
        'a pending task, with every permission',
        PENDING,
        ALL_PERMISSIONS,
        ['Complete', 'Skip', 'Reschedule', 'Send reminder'],
      ],
      ['a pending task, with only complete', PENDING, [CAN_COMPLETE], ['Complete', 'Skip']],
      ['a pending task, with only update', PENDING, [CAN_UPDATE], ['Reschedule']],
      ['a pending task, with only notify', PENDING, [CAN_NOTIFY], ['Send reminder']],
      ['a completed task, with every permission', COMPLETED, ALL_PERMISSIONS, ['Reopen', 'Reschedule']],
    ]

    it.each(cases)('offers the right actions for %s', async (_name, status, granted, expected) => {
      const { user } = await openHome([plain({ status, dueDate: at(9), originalDueDate: at(9) })], {
        permissions: granted,
      })
      if (status === COMPLETED) await unfold(user, 'done')
      await user.click(screen.getByRole('button', { name: 'Plain' }))
      await screen.findByRole('heading', { name: 'Plain' })

      expect(actionsShown()).toEqual(expected)
    })

    it('is read-only without any permission: no actions, and the notes and assignee are locked', async () => {
      await openDrawerFor('Plain', [plain()], { permissions: [] })

      expect(inDrawer().getByText('Read-only')).toBeInTheDocument()
      expect(actionsShown()).toEqual([])
      expect(inDrawer().getByPlaceholderText('Add a note…')).toBeDisabled()
      expect(inDrawer().getByRole('combobox')).toHaveAttribute('aria-disabled', 'true')
    })

    it('is not read-only with any one permission', async () => {
      await openDrawerFor('Plain', [plain()], { permissions: [CAN_NOTIFY] })

      expect(inDrawer().queryByText('Read-only')).not.toBeInTheDocument()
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

  describe('completing with a date', () => {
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

    it('can be cancelled', async () => {
      const { user, backend } = await openDrawerFor('Plain', [plain()])
      await user.click(inDrawer().getByRole('button', { name: 'Complete' }))

      await user.click(within(popover()).getByRole('button', { name: 'Cancel' }))

      await waitFor(() => expect(document.querySelector('.MuiPopover-paper')).not.toBeInTheDocument())
      expect(backend.sent('PATCH', /complete$/)).toHaveLength(0)
    })

    it('sends the completion date that was picked', async () => {
      const { user, backend } = await openDrawerFor('Plain', [plain()])
      await user.click(inDrawer().getByRole('button', { name: 'Complete' }))

      pickDate('2026-03-09', '2026-03-11')
      await user.click(confirm('Complete'))

      await waitFor(() => expect(backend.sent('PATCH', '/v1/task-instances/p1/complete')).toHaveLength(1))
      expect(JSON.stringify(backend.sent('PATCH', '/v1/task-instances/p1/complete')[0].body)).toContain('2026-03-09')
    })

    it.each([
      ['2026-03-04', true, 'the oldest date a weekly task allows'],
      ['2026-03-03', false, 'before that'],
      ['2026-03-11', true, 'today'],
      ['2026-03-12', false, 'tomorrow'],
    ])('for completion, %s is %s (%s)', async (date, allowed) => {
      const { user } = await openDrawerFor('Plain', [plain()])
      await user.click(inDrawer().getByRole('button', { name: 'Complete' }))

      pickDate(date, '2026-03-11')

      if (allowed) expect(confirm('Complete')).toBeEnabled()
      else expect(confirm('Complete')).toBeDisabled()
    })

    it('proposes tomorrow for a reschedule, and moves the task', async () => {
      const { user, backend } = await openDrawerFor('Plain', [plain()])

      await user.click(inDrawer().getByRole('button', { name: 'Reschedule' }))
      expect(dateField('2026-03-12')).toBeInTheDocument()
      await user.click(confirm('Reschedule'))

      await waitFor(() => expect(backend.sent('PATCH', '/v1/task-instances/p1')).toHaveLength(1))
      await waitFor(() => expect(document.querySelector('.MuiPopover-paper')).not.toBeInTheDocument())
    })

    it('reschedules to the date that was picked', async () => {
      const { user, backend } = await openDrawerFor('Plain', [plain()])
      await user.click(inDrawer().getByRole('button', { name: 'Reschedule' }))

      pickDate('2026-03-14', '2026-03-12')
      await user.click(confirm('Reschedule'))

      await waitFor(() => expect(backend.sent('PATCH', '/v1/task-instances/p1')).toHaveLength(1))
      const { dueDate } = backend.sent('PATCH', '/v1/task-instances/p1')[0].body as { dueDate: string }
      const dayInMs = 24 * 60 * 60 * 1000
      expect(Math.abs(Date.parse(dueDate) - Date.UTC(2026, 2, 14))).toBeLessThan(dayInMs)
    })

    it.each([
      ['2026-03-11', false, 'today, which is not in the future'],
      ['2026-03-12', true, 'tomorrow'],
      ['2026-03-18', true, 'the furthest day a weekly task allows'],
      ['2026-03-19', false, 'beyond that'],
    ])('for rescheduling, %s is %s (%s)', async (date, allowed) => {
      const { user } = await openDrawerFor('Plain', [plain()])
      await user.click(inDrawer().getByRole('button', { name: 'Reschedule' }))

      pickDate(date, '2026-03-12')

      if (allowed) expect(confirm('Reschedule')).toBeEnabled()
      else expect(confirm('Reschedule')).toBeDisabled()
    })

    it('ignores an emptied date field', async () => {
      const { user } = await openDrawerFor('Plain', [plain()])
      await user.click(inDrawer().getByRole('button', { name: 'Complete' }))

      pickDate('', '2026-03-11')

      expect(dateField('2026-03-11')).toBeInTheDocument()
      expect(confirm('Complete')).toBeEnabled()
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
