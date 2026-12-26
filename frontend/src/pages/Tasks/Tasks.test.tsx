import { act, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw/http'
import { permissions } from 'task-service-common'
import { describe, expect, it } from 'vitest'

import {
  ada,
  ALL_PERMISSIONS,
  api,
  bob,
  drawerPaper,
  expectDrawerClosed,
  gate,
  inDrawer,
  openTasks,
  respond,
  setUpTasksTests,
  startBackend,
  task,
  type User,
} from './Tasks.test.fixtures.ts'

import { useAuthStore } from '@/stores'
import { authApi, renderApp, server, signIn } from '@/tests'

setUpTasksTests()

const row = (title: string) => screen.getByText(title).closest('button') as HTMLElement
const lastSearch = (backend: Awaited<ReturnType<typeof openTasks>>['backend']) =>
  backend.sent('GET', '/v1/tasks').at(-1)!.search

describe('loading and errors', () => {
  it('shows a progress indicator instead of the page while the list loads', async () => {
    const hold = gate()
    startBackend([])
    server.use(
      http.get(api('/v1/tasks'), async () => {
        await hold.opened
        return respond([])
      }),
    )
    renderApp('/tasks', { signedIn: true, permissions: ALL_PERMISSIONS })

    expect((await screen.findAllByRole('progressbar')).length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: 'New task' })).not.toBeInTheDocument()

    hold.release()
    expect(await screen.findByRole('button', { name: 'New task' })).toBeInTheDocument()
  })

  it('explains the problem when the list cannot be loaded', async () => {
    startBackend([])
    server.use(http.get(api('/v1/tasks'), () => new HttpResponse(null, { status: 500 })))
    renderApp('/tasks', { signedIn: true, permissions: ALL_PERMISSIONS })

    expect(await screen.findByText(/Couldn’t load tasks:/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'New task' })).not.toBeInTheDocument()
  })
})

describe('the list', () => {
  it('starts with the first page of active tasks', async () => {
    const { backend } = await openTasks([task('t1', 'Bins'), task('t2', 'Old', { isActive: false })])

    expect(Object.fromEntries(lastSearch(backend))).toEqual({ active: 'active', page: '1', limit: '50' })
    expect(screen.getByText('Bins')).toBeInTheDocument()
    expect(screen.queryByText('Old')).not.toBeInTheDocument()
    expect(screen.getByText('Showing 1–1 of 1 task · Page 1 of 1')).toBeInTheDocument()
  })

  it('shows what each task is about', async () => {
    await openTasks([
      task('t1', 'Bins', {
        description: 'Both of them',
        recurrence: 7,
        priority: 'high',
        effort: 'small',
        taskArea: ['Outside', 'Kitchen'],
      }),
      task('t2', 'Boiler', { recurrence: 0 }),
    ])

    const bins = within(row('Bins'))
    for (const text of ['Both of them', 'Weekly', /high/i, 'Small effort', 'Outside', 'Kitchen']) {
      expect(bins.getByText(text)).toBeInTheDocument()
    }
    expect(within(row('Boiler')).getByText('Once')).toBeInTheDocument()
    expect(within(row('Boiler')).queryByText('Inactive')).not.toBeInTheDocument()
  })

  it('opens a task, and closes it again', async () => {
    const { user } = await openTasks([task('t1', 'Bins'), task('t2', 'Boiler')])

    await user.click(row('Boiler'))
    expect(await inDrawer().findByRole('heading', { name: 'Boiler' })).toBeInTheDocument()

    await user.click(inDrawer().getByRole('button', { name: 'Close' }))
    await expectDrawerClosed()
  })

  it('has no drawer open at first', async () => {
    await openTasks([task('t1', 'Bins')])

    expect(drawerPaper()).not.toBeInTheDocument()
  })
})

describe('filters', () => {
  const tasks = () => [
    task('t1', 'Bins', { taskArea: ['Outside'] }),
    task('t2', 'Boiler', { recurrence: 0, assignedTo: bob.id }),
    task('t3', 'Attic', { isActive: false }),
  ]
  const shown = () => ['Bins', 'Boiler', 'Attic'].filter((title) => screen.queryByText(title))
  const showFilters = (user: User) => user.click(screen.getByRole('button', { name: 'Show filters' }))
  const choose = async (user: User, groupName: string, name: string) =>
    user.click(within(screen.getByRole('group', { name: groupName })).getByRole('button', { name }))

  it('are hidden until asked for, and can be hidden again', async () => {
    const { user } = await openTasks(tasks())
    expect(screen.queryByRole('group', { name: 'Active filter' })).not.toBeInTheDocument()

    await showFilters(user)
    expect(screen.getByRole('group', { name: 'Active filter' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Hide filters' }))
    expect(screen.queryByRole('group', { name: 'Active filter' })).not.toBeInTheDocument()
  })

  it.each([
    ['Assigned to filter', bob.name, 'assignedTo', bob.id, ['Boiler']],
    ['Assigned to filter', ada.name, 'assignedTo', ada.id, ['Bins']],
    ['Active filter', 'Inactive', 'active', 'inactive', ['Attic']],
    ['Active filter', 'All', 'active', 'all', ['Bins', 'Boiler', 'Attic']],
    ['Recurrence filter', 'Once', 'recurrence', 'once', ['Boiler']],
    ['Recurrence filter', 'Recurring', 'recurrence', 'recurring', ['Bins']],
  ])('%s: %s', async (groupName, choice, param, value, expected) => {
    const { user, backend } = await openTasks(tasks())
    await showFilters(user)

    await choose(user, groupName, choice)

    await waitFor(() => expect(shown()).toEqual(expected))
    expect(lastSearch(backend).get(param)).toBe(value)
  })

  it('keeps a choice that is clicked again', async () => {
    const { user } = await openTasks(tasks())
    await showFilters(user)
    await choose(user, 'Recurrence filter', 'Once')
    await waitFor(() => expect(shown()).toEqual(['Boiler']))

    await choose(user, 'Recurrence filter', 'Once')

    expect(shown()).toEqual(['Boiler'])
    expect(screen.getByRole('button', { name: 'Once' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('searches by title once Enter is pressed', async () => {
    const { user } = await openTasks(tasks())
    await showFilters(user)

    await user.type(screen.getByLabelText('Title'), 'boil')
    expect(shown()).toEqual(['Bins', 'Boiler'])
    await user.keyboard('{Enter}')

    await waitFor(() => expect(shown()).toEqual(['Boiler']))
  })

  it('narrows the list to tasks in any of the chosen areas', async () => {
    const { user, backend } = await openTasks(
      [
        task('t1', 'Bins', { taskArea: ['Outside'] }),
        task('t2', 'Boiler', { taskArea: ['Garage'] }),
        task('t3', 'Attic'),
      ],
      { taskAreas: ['Garage', 'Outside'] },
    )
    await showFilters(user)
    const pickArea = async (name: string) => {
      await user.click(screen.getByLabelText('Task Areas'))
      await user.click(await screen.findByRole('option', { name }))
    }

    await pickArea('Garage')
    await waitFor(() => expect(shown()).toEqual(['Boiler']))

    await pickArea('Outside')
    await waitFor(() => expect(shown()).toEqual(['Bins', 'Boiler']))
    expect(lastSearch(backend).getAll('taskArea')).toEqual(['Garage', 'Outside'])
  })

  it('start again at active tasks after signing out and in', async () => {
    const { user } = await openTasks(tasks())
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    await waitFor(() => expect(shown()).toEqual(['Bins', 'Boiler', 'Attic']))

    server.use(http.get(authApi('/v1/cors/platform/:app/profile/:id/logout'), () => HttpResponse.json({})))
    await act(() => useAuthStore.getState().logout())
    await screen.findByRole('heading', { name: 'Sign In' })
    act(() => signIn({ isSuperUser: true }))
    await user.click(await screen.findByRole('link', { name: 'Tasks' }))

    expect(await screen.findByText('Bins')).toBeInTheDocument()
    expect(shown()).toEqual(['Bins', 'Boiler'])
  })

  it('says when nothing matches, and can be cleared', async () => {
    const { user, backend } = await openTasks(tasks())
    await showFilters(user)
    await user.type(screen.getByLabelText('Title'), 'nothing like this{Enter}')
    expect((await screen.findAllByText('No tasks match your filters.')).length).toBeGreaterThan(0)

    await user.click(screen.getByRole('button', { name: 'Clear filters' }))

    await waitFor(() => expect(shown()).toEqual(['Bins', 'Boiler', 'Attic']))
    expect(Object.fromEntries(lastSearch(backend))).toEqual({ page: '1', limit: '50' })
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
  })

  it('marks an inactive task', async () => {
    const { user } = await openTasks(tasks())
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))

    expect(within((await screen.findByText('Attic')).closest('button')!).getByText('Inactive')).toBeInTheDocument()
  })

  it('invites the user to create a task when there are none at all', async () => {
    const { user } = await openTasks([])
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))

    expect(await screen.findByText('No tasks yet. Create the first one with “New task”.')).toBeInTheDocument()
    expect(screen.getByText('No tasks to show.')).toBeInTheDocument()
  })
})

describe('paging', () => {
  const sixty = () => Array.from({ length: 60 }, (_, i) => task(`t${i + 1}`, `Task ${i + 1}`))

  it('is absent when there is nothing to page through', async () => {
    await openTasks([])

    expect(screen.queryByRole('button', { name: 'Go to next page' })).not.toBeInTheDocument()
  })

  it('goes to the next page and back', async () => {
    const { user } = await openTasks(sixty())
    expect(screen.getByText('Showing 1–50 of 60 tasks · Page 1 of 2')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Go to next page' }))

    expect(await screen.findByText('Showing 51–60 of 60 tasks · Page 2 of 2')).toBeInTheDocument()
    expect(screen.getByText('Task 51')).toBeInTheDocument()
    expect(screen.queryByText('Task 50')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Go to previous page' }))
    expect(await screen.findByText('Task 50')).toBeInTheDocument()
  })

  it('returns to the first page when a filter changes, without asking for the old page of the new list', async () => {
    const { user, backend } = await openTasks(sixty())
    await user.click(screen.getByRole('button', { name: 'Go to next page' }))
    await screen.findByText('Task 51')
    await user.click(screen.getByRole('button', { name: 'Show filters' }))

    await user.type(screen.getByLabelText('Title'), 'Task 7{Enter}')

    expect(await screen.findByText('Showing 1–1 of 1 task · Page 1 of 1')).toBeInTheDocument()
    const filtered = backend.sent('GET', '/v1/tasks').filter((r) => r.search.get('title') === 'Task 7')
    expect(filtered.map((r) => r.search.get('page'))).toEqual(['1'])
  })

  it('returns to the first page when the page size changes', async () => {
    const { user, backend } = await openTasks(sixty())
    await user.click(screen.getByRole('button', { name: 'Go to next page' }))
    await screen.findByText('Task 51')

    await user.click(screen.getByRole('combobox', { name: /rows per page/i }))
    await user.click(await screen.findByRole('option', { name: '100' }))

    expect(await screen.findByText('Showing 1–60 of 60 tasks · Page 1 of 1')).toBeInTheDocument()
    expect(lastSearch(backend).get('limit')).toBe('100')
    expect(lastSearch(backend).get('page')).toBe('1')
  })
})

describe('permissions', () => {
  it('offers to create a task only to those who may', async () => {
    await openTasks([task('t1', 'Bins')], {
      permissions: ALL_PERMISSIONS.filter((p) => p !== permissions.tasks.create),
    })

    expect(screen.getByText('Bins')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'New task' })).not.toBeInTheDocument()
  })
})
