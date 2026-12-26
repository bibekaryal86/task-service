import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw/http'
import { PAGE_DEFAULT_LIMIT, permissions } from 'task-service-common'
import { beforeEach, expect, vi } from 'vitest'

import { BASE_URL } from '@/constants'
import { renderApp, resetApp, server } from '@/tests'

// Shared by the tests of the tasks page: Tasks.test.tsx (the list), Tasks.create.test.tsx and Tasks.edit.test.tsx (the
// two forms of the drawer).
//
// The page is rendered inside the real app (router, auth, members, header, toasts) against a small in-memory backend, so
// creating, saving or deleting a task changes what the next request returns. Dates are built with the local-time
// constructor, so the tests do not depend on the machine's timezone.

export const CAN_ADD_REMINDER = permissions.notificationConfigs.create
export const CAN_REMOVE_REMINDER = permissions.notificationConfigs.update
export const ALL_PERMISSIONS = [
  permissions.tasks.create,
  permissions.tasks.update,
  permissions.tasks.delete,
  permissions.taskItems.create,
  permissions.taskItems.update,
  permissions.taskInstances.create,
  CAN_ADD_REMINDER,
  CAN_REMOVE_REMINDER,
]

export const api = (path: string) => `${window.location.origin}${BASE_URL}${path}`
export const at = (day: number, hour = 10) => new Date(2026, 2, day, hour, 0).toISOString()

export const ada = { id: '7', name: 'Ada Lovelace', email: 'ada@example.com' } // the signed-in user
export const bob = { id: '8', name: 'Bob Builder', email: 'bob@example.com' }

export interface Item {
  id: string
  title: string
  position: number
  isActive: boolean
}

export interface Reminder {
  id: string
  leadTime: string
  sendTime: string
  isActive: boolean
}

export interface Instance {
  id: string
  status: string
  dueDate: string
  assignedTo: string
  completedBy: string | null
  completedAt: string | null
}

export interface Task {
  id: string
  title: string
  description: string
  recurrence: number
  priority: string
  effort: string
  taskArea: string[]
  assignedTo: string
  startDate: string
  endDate: string | null
  isActive: boolean
  updatedAt: string
  updatedByUser: string
  taskItems: Item[]
  taskInstances: Instance[]
  notificationConfigs: Reminder[]
}

export const task = (id: string, title: string, over: Partial<Task> = {}): Task => ({
  id,
  title,
  description: '',
  recurrence: 7,
  priority: 'medium',
  effort: 'medium',
  taskArea: [],
  assignedTo: ada.id,
  startDate: at(1),
  endDate: null,
  isActive: true,
  updatedAt: at(2),
  updatedByUser: '',
  taskItems: [],
  taskInstances: [],
  notificationConfigs: [],
  ...over,
})

export const item = (id: string, title: string, position: number, isActive = true): Item => ({
  id,
  title,
  position,
  isActive,
})

export const reminder = (id: string, leadTime: string, sendTime = '06:00:00', isActive = true): Reminder => ({
  id,
  leadTime,
  sendTime,
  isActive,
})

export const instance = (id: string, dueDate: string, over: Partial<Instance> = {}): Instance => ({
  id,
  status: 'pending',
  dueDate,
  assignedTo: ada.id,
  completedBy: null,
  completedAt: null,
  ...over,
})

export interface Recorded {
  method: string
  path: string
  search: URLSearchParams
  body: unknown
}

export const respond = (data: unknown[], pageInfo = { pageNumber: 1, totalItems: data.length, totalPages: 1 }) =>
  HttpResponse.json({ data, metadata: { responsePageInfo: { perPage: PAGE_DEFAULT_LIMIT, ...pageInfo } } })

/** The real server stores these in capitals. */
const stored = (fields: Partial<Task>): Partial<Task> => ({
  ...fields,
  ...(fields.title !== undefined && { title: fields.title.toUpperCase() }),
  ...(fields.description !== undefined && { description: fields.description.toUpperCase() }),
  ...(fields.taskArea !== undefined && { taskArea: fields.taskArea.map((area) => area.toUpperCase()) }),
})

export const startBackend = (initial: Task[], { taskAreas = [] }: { taskAreas?: string[] } = {}) => {
  let tasks: Task[] = JSON.parse(JSON.stringify(initial))
  let nextId = 1
  const requests: Recorded[] = []
  const find = (id: unknown) => tasks.find((t) => t.id === id)!
  const track = async (request: Request) => {
    const url = new URL(request.url)
    const text = await request.clone().text()
    const body = text ? JSON.parse(text) : undefined
    requests.push({
      method: request.method,
      path: url.pathname.slice(BASE_URL.length),
      search: url.searchParams,
      body,
    })
    return body
  }
  const matches = (t: Task, search: URLSearchParams) => {
    const [active, recurrence] = [search.get('active'), search.get('recurrence')]
    const areas = search.getAll('taskArea')
    return (
      (!active || active === 'all' || t.isActive === (active === 'active')) &&
      (!recurrence || recurrence === 'all' || t.recurrence > 0 === (recurrence === 'recurring')) &&
      [null, 'all', t.assignedTo].includes(search.get('assignedTo')) &&
      t.title.toLowerCase().includes((search.get('title') ?? '').toLowerCase()) &&
      // As in the real server, areas are read from repeated `taskArea` parameters, and other spellings are ignored
      (areas.length === 0 || areas.some((area) => t.taskArea.includes(area)))
    )
  }

  server.use(
    http.get(api('/v1/members'), () => respond([ada, bob])),
    http.get(api('/v1/tasks/task-areas'), () => respond(taskAreas)),
    http.get(api('/v1/tasks'), async ({ request }) => {
      await track(request)
      const { searchParams } = new URL(request.url)
      const [page, limit] = [Number(searchParams.get('page')), Number(searchParams.get('limit'))]
      const found = tasks.filter((t) => matches(t, searchParams))
      return respond(found.slice((page - 1) * limit, page * limit), {
        pageNumber: page,
        totalItems: found.length,
        totalPages: Math.ceil(found.length / limit),
      })
    }),
    http.get(api('/v1/tasks/:id'), async ({ request, params }) => {
      await track(request)
      return find(params.id) ? respond([find(params.id)]) : new HttpResponse(null, { status: 404 })
    }),
    http.post(api('/v1/tasks'), async ({ request }) => {
      const fields = await track(request)
      tasks.push(task(`new-${nextId++}`, fields.title, stored(fields)))
      return respond([tasks.at(-1)])
    }),
    http.patch(api('/v1/tasks/:id'), async ({ request, params }) => {
      Object.assign(find(params.id), stored(await track(request)))
      return respond([find(params.id)])
    }),
    http.delete(api('/v1/tasks/:id'), async ({ request, params }) => {
      await track(request)
      tasks = tasks.filter((t) => t.id !== params.id)
      return respond([])
    }),
    http.post(api('/v1/tasks/:id/items'), async ({ request, params }) => {
      find(params.id).taskItems.push({ id: `new-${nextId++}`, ...(await track(request)) })
      return respond([])
    }),
    http.patch(api('/v1/tasks/:id/items/:itemId'), async ({ request, params }) => {
      Object.assign(
        find(params.id).taskItems.find((i) => i.id === params.itemId)!,
        await track(request),
      )
      return respond([])
    }),
    http.post(api('/v1/tasks/:id/notification-configs'), async ({ request, params }) => {
      find(params.id).notificationConfigs.push({ id: `new-${nextId++}`, ...(await track(request)) })
      return respond([])
    }),
    http.patch(api('/v1/tasks/:id/notification-configs/:configId'), async ({ request, params }) => {
      const target = find(params.id).notificationConfigs.find((c) => c.id === params.configId)!
      Object.assign(target, await track(request))
      return respond([])
    }),
    // Without an assignee, the server uses the one of the task
    http.post(api('/v1/task-instances'), async ({ request }) => {
      const body = await track(request)
      const target = find(body.taskId)
      target.taskInstances.push(instance(`new-${nextId++}`, body.dueDate, { assignedTo: target.assignedTo, ...body }))
      return respond([])
    }),
  )

  const sent = (method: string, path: string) => requests.filter((r) => r.method === method && r.path === path)
  /** Everything that asked for a change. */
  const changes = () => requests.filter((r) => r.method !== 'GET')

  return { sent, changes }
}

export const openTasks = async (
  tasks: Task[],
  {
    permissions: granted = ALL_PERMISSIONS,
    email = ada.email,
    taskAreas = [],
  }: { permissions?: string[]; email?: string; taskAreas?: string[] } = {},
) => {
  const backend = startBackend(tasks, { taskAreas })
  const rendered = renderApp('/tasks', { signedIn: true, permissions: granted, email })
  await screen.findByRole('heading', { name: 'Tasks', level: 1 })
  return { backend, ...rendered }
}
export type User = Awaited<ReturnType<typeof openTasks>>['user']

// ----- page helpers -----

export const drawerPaper = () => document.querySelector('.MuiDrawer-paper') as HTMLElement | null
export const inDrawer = () => within(drawerPaper()!)
export const expectDrawerClosed = () => waitFor(() => expect(drawerPaper()).not.toBeInTheDocument())
/** The row of controls that a field stands in: several sections of the drawer have an "Add" button. */
export const rowOf = (field: HTMLElement) => within(field.closest('.MuiStack-root') as HTMLElement)
export const pickOption = async (user: User, select: HTMLElement, name: string) => {
  await user.click(select)
  await user.click(await screen.findByRole('option', { name }))
}
export const gate = () => {
  let release!: () => void
  const opened = new Promise<void>((resolve) => (release = resolve))
  return { opened, release }
}

/** Call once at the top of every test file that uses these fixtures. */
export const setUpTasksTests = () => {
  beforeEach(() => {
    resetApp()
    vi.spyOn(console, 'log').mockImplementation(() => {}) // the API client logs every failed request
  })
}
