import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw/http'
import { PAGE_MAX_LIMIT } from 'task-service-common'
import { describe, expect, it } from 'vitest'

// The calendar shows the same task instances as the home page, so it shares the fake backend, whose "today" is
// Wednesday 11 March 2026, noon. The rules of the action bar are covered in TaskInstanceActionBar.test.tsx.
import {
  ALL_PERMISSIONS,
  api,
  at,
  bob,
  COMPLETED,
  gate,
  type Instance,
  instance,
  item,
  setUpHomeTests,
  SKIPPED,
  startBackend,
} from '../Home/Home.test.fixtures.ts'

import { renderApp, server } from '@/tests'

setUpHomeTests()

const expectLoaded = () => waitFor(() => expect(screen.queryByRole('progressbar')).not.toBeInTheDocument())

const openCalendar = async (
  instances: Instance[],
  { permissions = ALL_PERMISSIONS }: { permissions?: string[] } = {},
) => {
  const backend = startBackend(instances)
  const rendered = renderApp('/calendar', { signedIn: true, permissions })
  await screen.findByRole('option', { name: bob.name }) // the members have loaded
  await expectLoaded()
  return { backend, ...rendered }
}
type User = Awaited<ReturnType<typeof openCalendar>>['user']

const month = () => screen.getByRole('heading', { level: 1 }).textContent
const day = (name: string) => screen.getByRole('button', { name: new RegExp(`${name}, 2026: `) })
const go = (user: User, name: 'Previous month' | 'Next month' | 'Today') =>
  user.click(screen.getByRole('button', { name }))
const showList = (user: User) => user.click(screen.getByRole('button', { name: 'List' }))
const drawer = () => document.querySelector('.MuiDrawer-paper') as HTMLElement
const openDay = async (user: User, name: string) => {
  await user.click(day(name))
  await within(drawer()).findByRole('heading', { name: new RegExp(name) })
}
const failList = () => server.use(http.get(api('/v1/task-instances'), () => new HttpResponse(null, { status: 500 })))

describe('the month', () => {
  it('starts at the current one, and asks for just that month', async () => {
    const { backend } = await openCalendar([])

    expect(month()).toBe('March 2026')
    const lists = backend.sent('GET', '/v1/task-instances')
    expect(Object.fromEntries(lists[0].search)).toEqual({
      dueFrom: new Date(2026, 2, 1).toISOString(),
      dueTo: new Date(2026, 3, 1).toISOString(),
      limit: String(PAGE_MAX_LIMIT),
      page: '1',
    })
  })

  it('lays out full weeks from Monday, where only the days of the month can be opened', async () => {
    await openCalendar([])

    const first = day('Sunday, March 1').parentElement!
    expect(first.previousElementSibling!.textContent).toBe('MonTueWedThuFriSatSun')
    expect(Array.from(first.children).map((cell) => cell.textContent)).toEqual([
      ...['23', '24', '25', '26', '27', '28'], // February
      ...Array.from({ length: 31 }, (_, i) => String(i + 1)),
      ...['1', '2', '3', '4', '5'], // April
    ])
    expect(screen.getAllByRole('button', { name: /, 2026: / })).toHaveLength(31)
  })

  it('goes back and forth, also across years, and returns to today', async () => {
    const { user, backend } = await openCalendar([])

    for (const expected of ['February 2026', 'January 2026', 'December 2025']) {
      await go(user, 'Previous month')
      expect(month()).toBe(expected)
    }
    await go(user, 'Next month')
    expect(month()).toBe('January 2026')
    await go(user, 'Today')
    expect(month()).toBe('March 2026')

    await waitFor(() =>
      expect(backend.sent('GET', '/v1/task-instances').at(-1)!.search.get('dueFrom')).toBe(
        new Date(2025, 11, 1).toISOString(),
      ),
    )
  })

  it('shows the tasks of the month it is moved to, and no others', async () => {
    const { user } = await openCalendar([
      instance('m', 'March task', at(31, 23)),
      instance('a', 'April task', new Date(2026, 3, 1).toISOString()), // midnight: the server includes it in March
    ])
    expect(screen.getByText('March task')).toBeInTheDocument()
    expect(screen.queryByText('April task')).not.toBeInTheDocument()

    await go(user, 'Next month')

    expect(await screen.findByText('April task')).toBeInTheDocument()
    expect(screen.queryByText('March task')).not.toBeInTheDocument()
  })

  it('shows a busy month to its last day', async () => {
    const busy = Array.from({ length: PAGE_MAX_LIMIT * 2 }, (_, i) => instance(`t${i}`, `Task ${i}`, at(1 + (i % 30))))
    const { backend } = await openCalendar([...busy, instance('last', 'Last', at(31))])

    expect(screen.getByText('Last')).toBeInTheDocument()
    expect(screen.getByText(new RegExp(`^0 of ${busy.length + 1} done`))).toBeInTheDocument()
    expect(backend.sent('GET', '/v1/task-instances').map((r) => r.search.get('page'))).toEqual(['1', '2', '3'])
  })

  it('shows progress while it loads', async () => {
    const hold = gate()
    startBackend([])
    server.use(
      http.get(api('/v1/task-instances'), async () => {
        await hold.opened
        return HttpResponse.json({
          data: [instance('b', 'Bins', at(11))],
          metadata: { responsePageInfo: { totalPages: 1 } },
        })
      }),
    )
    const { user } = renderApp('/calendar', { signedIn: true, permissions: ALL_PERMISSIONS })

    expect(await screen.findByRole('progressbar')).toBeInTheDocument()
    expect(month()).toBe('March 2026')
    expect(screen.getByText('Loading…')).toBeInTheDocument()
    await showList(user)
    expect(screen.queryByText(/Nothing scheduled/)).not.toBeInTheDocument() // that is not known yet

    hold.release()
    expect(await screen.findByText('Bins')).toBeInTheDocument()
    await expectLoaded()
  })

  it.each([
    ['calendar', false],
    ['list', true],
  ])(
    'shows only the problem when it cannot be loaded (%s), and can still move to another month',
    async (_name, list) => {
      const { user } = await openCalendar([instance('b', 'Bins', at(11))])
      if (list) await showList(user)
      failList()

      await go(user, 'Next month')

      expect(await screen.findByText(/Couldn’t load this month:/)).toBeVisible()
      expect(screen.queryByText(/Nothing scheduled|Loading|of \d+ done/)).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /, 2026: / })).not.toBeInTheDocument()

      await go(user, 'Previous month')
      expect(screen.queryByText(/Couldn’t load this month:/)).not.toBeInTheDocument()
      expect(screen.getByText('Bins')).toBeInTheDocument()
    },
  )
})

describe('the summary and the days', () => {
  const tasks = () => [
    instance('1', 'Late', at(4)),
    instance('2', 'Done', at(4), { status: COMPLETED, assignedTo: bob.id }),
    instance('3', 'Skipped', at(5), { status: SKIPPED }),
    instance('4', 'Coming', at(20), { assignedTo: bob.id }),
  ]
  const show = (user: User, name: string) => user.selectOptions(screen.getByLabelText('Show'), name)

  it('says when the month is empty', async () => {
    await openCalendar([])

    expect(screen.getByText('Nothing scheduled this month')).toBeInTheDocument()
  })

  it('counts what is done and overdue in the month, and what is done on each day', async () => {
    await openCalendar(tasks())

    expect(screen.getByText('1 of 4 done · 1 overdue')).toBeInTheDocument()
    expect(day('Wednesday, March 4')).toHaveAccessibleName('Wednesday, March 4, 2026: 1 of 2 done')
    expect(within(day('Wednesday, March 4')).getByText('1/2')).toBeInTheDocument()
    expect(day('Friday, March 6')).toHaveAccessibleName('Friday, March 6, 2026: 0 of 0 done')
  })

  it('leaves out overdue when nothing is', async () => {
    await openCalendar([instance('4', 'Coming', at(20))])

    expect(screen.getByText('0 of 1 done')).toBeInTheDocument()
  })

  it('names three tasks a day at most, and says how many more there are', async () => {
    await openCalendar(
      ['One', 'Two', 'Three', 'Four', 'Five']
        .map((title, i) => instance(title, title, at(12, 8 + i)))
        .concat(['A', 'B', 'C'].map((title, i) => instance(title, title, at(13, 8 + i)))),
    )

    expect(within(day('Thursday, March 12')).getByText('+2 more')).toBeInTheDocument()
    expect(screen.getByText('Three')).toBeInTheDocument()
    expect(screen.queryByText('Four')).not.toBeInTheDocument()
    expect(within(day('Friday, March 13')).queryByText(/more/)).not.toBeInTheDocument()
  })

  it('can be narrowed to one member, and back to everyone', async () => {
    const { user } = await openCalendar(tasks())

    await show(user, bob.name)
    expect(screen.getByText('1 of 2 done')).toBeInTheDocument()
    expect(screen.queryByText('Late')).not.toBeInTheDocument()
    expect(screen.getByText('Coming')).toBeInTheDocument()

    await show(user, 'Everyone')
    expect(screen.getByText('1 of 4 done · 1 overdue')).toBeInTheDocument()
  })

  it('keeps the chosen member in the other view and in another month', async () => {
    const { user } = await openCalendar([...tasks(), instance('5', 'Later', new Date(2026, 3, 9).toISOString())])
    await show(user, bob.name)

    await showList(user)
    expect(screen.getByText('1 of 2 done')).toBeInTheDocument()

    await go(user, 'Next month')
    await expectLoaded()
    expect(screen.getByText('Nothing scheduled this month')).toBeInTheDocument()
  })
})

const finished = (over: Partial<Instance> & { completedBy?: string } = {}) =>
  instance('b1', 'Bins', at(9), {
    status: COMPLETED,
    completedAt: at(10),
    completedBy: bob.id,
    notes: 'Both of them',
    task: { title: 'Bins', priority: 'high', recurrence: 7 },
    taskInstanceItems: [item('a', 'Sort', true), item('b', 'Carry')],
    ...over,
  } as Partial<Instance>)

describe('a day', () => {
  it('opens with its tasks, and closes', async () => {
    const { user } = await openCalendar([
      instance('1', 'Late', at(9)),
      finished(),
      instance('3', 'Another day', at(10)),
    ])

    await openDay(user, 'Monday, March 9')

    const inDrawer = within(drawer())
    expect(inDrawer.getByText('1 done')).toBeInTheDocument()
    expect(inDrawer.getByText('1 overdue')).toBeInTheDocument()
    expect(inDrawer.getByText('Late')).toBeInTheDocument()
    expect(inDrawer.queryByText('Another day')).not.toBeInTheDocument()

    await user.click(inDrawer.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(drawer()).not.toBeInTheDocument())
  })

  it('says when nothing is scheduled', async () => {
    const { user } = await openCalendar([])

    await openDay(user, 'Tuesday, March 10')

    expect(within(drawer()).getByText('Nothing scheduled on this day.')).toBeInTheDocument()
  })
})

describe('the list', () => {
  it('has a section for each day with tasks, in order, and marks today', async () => {
    const { user } = await openCalendar([
      instance('1', 'Late', at(4)),
      instance('2', 'Now', at(11, 18)),
      instance('3', 'Coming', at(20)),
      instance('4', 'Coming too', at(20)),
    ])

    await showList(user)

    const headings = screen.getAllByRole('heading', { level: 2 })
    expect(headings.map((h) => h.textContent)).toEqual(['Wed, Mar 4', 'Wed, Mar 11', 'Fri, Mar 20'])
    expect(headings.map((h) => within(h.parentElement!).queryByText('Today') !== null)).toEqual([false, true, false])
    expect(within(headings[2].parentElement!).getByText('2 pending')).toBeInTheDocument()
  })

  it('says when the month is empty', async () => {
    const { user } = await openCalendar([])

    await showList(user)

    expect(screen.getByText('Nothing scheduled this month.')).toBeInTheDocument()
  })

  it('stays when it is chosen again, and gives way to the calendar', async () => {
    const { user } = await openCalendar([])
    await showList(user)
    await showList(user)
    expect(screen.queryByRole('button', { name: /March 11, 2026/ })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Calendar' }))
    expect(day('Wednesday, March 11')).toBeInTheDocument()
  })
})

// A task looks and behaves the same in the day drawer and in the list.
describe.each([
  ['the day drawer', true],
  ['the list', false],
])('a task in %s', (_view, inDay) => {
  const open = async (task: Instance, dayName: string, options: Parameters<typeof openCalendar>[1] = {}) => {
    const page = await openCalendar([task], options)
    if (inDay) await openDay(page.user, dayName)
    else await showList(page.user)
    return page
  }
  const bins = (over: Partial<Instance> = {}) => instance('b1', 'Bins', at(12, 18), over)
  const TODAY = 'Thursday, March 12'
  const card = () =>
    within(
      within(inDay ? drawer() : document.body)
        .getByText('Bins')
        .closest('.MuiPaper-root') as HTMLElement,
    )
  const act = (user: User, name: string) => user.click(card().getByRole('button', { name }))
  const confirmDate = async (user: User, name: 'Complete' | 'Reschedule') =>
    user.click(within(document.querySelector('.MuiPopover-paper') as HTMLElement).getByRole('button', { name }))

  it('shows who did it and when, its notes and its checklist', async () => {
    await open(finished(), 'Monday, March 9')

    for (const text of ['Ada Lovelace', 'Due 2026-03-09', 'High', 'Done', 'Checklist 1/2', 'Sort', 'Carry']) {
      expect(card().getByText(text)).toBeInTheDocument()
    }
    expect(card().getByText(/Completed by Bob Builder · 2026-03-10/)).toBeInTheDocument()
    expect(card().getByText(/Both of them/)).toBeInTheDocument()
  })

  it.each([
    ['someone who is no longer a member', '99', 'Completed by Unknown Member · 2026-03-10'],
    ['nobody in particular', '', 'Completed · 2026-03-10'],
  ])('says who completed it: %s', async (_name, completedBy, expected) => {
    await open(finished({ completedBy, notes: '' }), 'Monday, March 9')

    expect(card().getByText(expected)).toBeInTheDocument()
  })

  it.each([
    ['Overdue', at(9), 'pending', 'Monday, March 9'],
    ['Overdue', at(10, 23), 'pending', 'Tuesday, March 10'],
    ['Pending', at(11, 0), 'pending', 'Wednesday, March 11'], // earlier today is not overdue, as on the home page
    ['Pending', at(12), 'pending', 'Thursday, March 12'],
    ['Skipped', at(9), SKIPPED, 'Monday, March 9'],
    ['Done', at(12), COMPLETED, 'Thursday, March 12'],
  ])('is marked %s', async (label, dueDate, status, dayName) => {
    await open(bins({ dueDate, status }), dayName)

    expect(card().getByText(label)).toBeInTheDocument()
    expect(card().queryByText(/^Checklist|^Completed/)).not.toBeInTheDocument()
  })

  it('can be completed, and that can be undone', async () => {
    const { user, backend } = await open(bins(), TODAY)

    await act(user, 'Complete')
    await confirmDate(user, 'Complete')

    expect(await screen.findByText('Completed “Bins”')).toBeVisible()
    expect(await card().findByText('Done')).toBeInTheDocument()
    expect(backend.sent('PATCH', '/v1/task-instances/b1/complete')).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Undo', hidden: true }))
    expect(await card().findByText('Pending')).toBeInTheDocument()
  })

  it('asks before it is completed with open items', async () => {
    const { user, backend } = await open(bins({ taskInstanceItems: [item('a', 'Sort')] }), TODAY)
    const ask = async () => {
      await act(user, 'Complete')
      await confirmDate(user, 'Complete')
      return within((await screen.findByText('1 item isn’t done.')).closest('[role=dialog]') as HTMLElement)
    }

    await user.click((await ask()).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(document.querySelector('.MuiDialog-root')).not.toBeInTheDocument())
    expect(backend.sent('PATCH', /complete$/)).toHaveLength(0)

    await user.click((await ask()).getByRole('button', { name: 'Complete all' }))
    expect(await card().findByText('Checklist 1/1')).toBeInTheDocument()
    expect(backend.sent('PATCH', '/v1/task-instances/b1/complete')[0].body).toMatchObject({ completeAllItems: true })
  })

  it('can be skipped and reopened', async () => {
    const { user } = await open(bins(), TODAY)

    await act(user, 'Skip')
    expect(await screen.findByText('Skipped “Bins”')).toBeVisible()
    expect(await card().findByText('Skipped')).toBeInTheDocument()

    await act(user, 'Reopen')
    expect(await card().findByText('Pending')).toBeInTheDocument()
  })

  it('moves to the day it is rescheduled to', async () => {
    const { user, backend } = await open(bins(), TODAY)

    await act(user, 'Reschedule')
    fireEvent.change(document.querySelector('.MuiPopover-paper input') as HTMLElement, {
      target: { value: '2026-03-14' },
    })
    await confirmDate(user, 'Reschedule')

    expect(await screen.findByText('Rescheduled to 2026-03-14 18:00')).toBeVisible()
    expect(backend.sent('PATCH', '/v1/task-instances/b1')[0].body).toEqual({ dueDate: at(14, 18) })
    if (inDay) expect(await within(drawer()).findByText('Nothing scheduled on this day.')).toBeInTheDocument()
    else expect(await screen.findByRole('heading', { name: 'Sat, Mar 14' })).toBeInTheDocument()
  })

  it('can send a reminder', async () => {
    const { user, backend } = await open(bins({ assignedTo: bob.id }), TODAY)

    await act(user, 'Send reminder')

    expect(await screen.findByText('Reminder sent to Bob Builder')).toBeVisible()
    expect(backend.sent('POST', '/v1/task-instances/b1/notify')).toHaveLength(1)
  })

  it('stays as it was when the server refuses', async () => {
    const { user } = await open(bins(), TODAY)
    server.use(http.patch(api('/v1/task-instances/b1/skip'), () => new HttpResponse(null, { status: 500 })))

    await act(user, 'Skip')

    expect((await screen.findAllByText('Server error - Please try again later')).length).toBeGreaterThan(0)
    expect(card().getByText('Pending')).toBeInTheDocument()
  })

  it('offers nothing without permission', async () => {
    await open(bins(), TODAY, { permissions: [] })

    expect(card().getByText('Read-only')).toBeInTheDocument()
    expect(card().queryByRole('button')).not.toBeInTheDocument()
  })
})
