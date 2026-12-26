import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw/http'
import { PAGE_DEFAULT_LIMIT, PAGE_MAX_LIMIT, permissions, TaskInstanceStatusSchema } from 'task-service-common'
import { afterEach, beforeEach, expect, vi } from 'vitest'

import { BASE_URL, HOME_TASK_GROUPS } from '@/constants'
import { renderApp, resetApp, server } from '@/tests'
import type { GroupKey } from '@/types'

// Shared by the tests of the home page: Home.test.tsx (the page) and Home.drawer.test.tsx (the details drawer).
//
// The home page is rendered inside the real app (router, auth, members, header, toasts) against a small in-memory
// backend, so completing, skipping or rescheduling a task changes what the next list request returns.
//
// "Today" is fixed to Wednesday 11 March 2026, noon, local time. Dates are built with the local-time constructor, so the
// tests do not depend on the machine's timezone.

export const NOW = new Date(2026, 2, 11, 12, 0)
export const at = (day: number, hour = 10) => new Date(2026, 2, day, hour, 0).toISOString()

export const {
  complete: CAN_COMPLETE,
  update: CAN_UPDATE,
  notify: CAN_NOTIFY,
  audit: CAN_AUDIT,
} = permissions.taskInstances
export const ALL_PERMISSIONS = [CAN_COMPLETE, CAN_UPDATE, CAN_NOTIFY, CAN_AUDIT]

export const PENDING = TaskInstanceStatusSchema.enum.pending
export const COMPLETED = TaskInstanceStatusSchema.enum.completed
export const SKIPPED = 'skipped'

export const origin = window.location.origin
export const api = (path: string) => `${origin}${BASE_URL}${path}`

export const ada = { id: '7', name: 'Ada Lovelace', email: 'ada@example.com' } // the signed-in user
export const bob = { id: '8', name: 'Bob Builder', email: 'bob@example.com' }

export interface Item {
  id: string
  title: string
  isCompleted: boolean
}

export interface Instance {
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

export const instance = (id: string, title: string, dueDate: string, over: Partial<Instance> = {}): Instance => ({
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

export const item = (id: string, title: string, isCompleted = false): Item => ({ id, title, isCompleted })

export interface Recorded {
  method: string
  path: string
  search: URLSearchParams
  body: unknown
}

export const startBackend = (
  initial: Instance[],
  { detail = {} }: { detail?: Record<string, Partial<Instance>> } = {},
) => {
  const instances: Instance[] = JSON.parse(JSON.stringify(initial))
  const requests: Recorded[] = []
  const find = (id: unknown) => instances.find((i) => i.id === id)
  const respond = (data: unknown[], pageInfo = {}) =>
    HttpResponse.json({
      data,
      metadata: { responsePageInfo: { totalItems: 0, totalPages: 0, pageNumber: 0, perPage: 0, ...pageInfo } },
    })
  // Filters, sorts and pages as the server does; both ends of the due range are included.
  const respondList = (search: URLSearchParams) => {
    const [status, from, to] = ['status', 'dueFrom', 'dueTo'].map((name) => search.get(name))
    const due = (i: Instance) => +new Date(i.dueDate)
    const found = instances
      .filter((i) => !status || i.status === status)
      .filter((i) => (!from || due(i) >= +new Date(from)) && (!to || due(i) <= +new Date(to)))
      .sort((a, b) => due(a) - due(b))
    const pageNumber = Number(search.get('page') ?? 1)
    const perPage = Math.min(Number(search.get('limit') ?? PAGE_DEFAULT_LIMIT), PAGE_MAX_LIMIT)
    return respond(found.slice((pageNumber - 1) * perPage, pageNumber * perPage), {
      totalItems: found.length,
      totalPages: Math.ceil(found.length / perPage),
      pageNumber,
      perPage,
    })
  }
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
      return respondList(new URL(request.url).searchParams)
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

/** One task on each of the days before today, so that together they fill more than one page of the list. */
export const manyBefore = (count: number, over: Partial<Instance> = {}) =>
  Array.from({ length: count }, (_, i) => instance(`old${i}`, `Old ${i}`, at(10 - i), over))

/** The page opens on the user's own tasks, so tests about someone else's task have to widen it first. */
export const showEveryone = (user: { click: (element: Element) => Promise<void> }) =>
  user.click(screen.getByRole('button', { name: 'Everyone' }))

export const openHome = async (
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

export const group = (key: GroupKey) => HOME_TASK_GROUPS.find((g) => g.key === key)!
export const section = (key: GroupKey) => document.getElementById(`g-${key}`)!.parentElement as HTMLElement
export const tile = (key: GroupKey) =>
  screen.getByRole('button', { name: new RegExp(`^\\d+\\s*${group(key).label}$`), hidden: true }) // hidden: a modal drawer hides the page
export const expectCount = async (key: GroupKey, count: number) =>
  waitFor(() => expect(tile(key)).toHaveTextContent(new RegExp(`^${count}\\s*${group(key).label}$`)))
export const titlesIn = (key: GroupKey) =>
  Array.from(section(key).querySelectorAll('button.MuiLink-root')).map((link) => link.textContent)
export const row = (title: string) =>
  screen.getByRole('button', { name: title }).closest('.MuiPaper-root') as HTMLElement
export const unfold = async (user: Awaited<ReturnType<typeof openHome>>['user'], key: GroupKey) => {
  await user.click(document.getElementById(`g-${key}`)!)
}
export const openMenu = async (user: Awaited<ReturnType<typeof openHome>>['user'], title: string) => {
  await user.click(within(row(title)).getByRole('button', { name: 'More actions' }))
}
export const gate = () => {
  let release!: () => void
  const opened = new Promise<void>((resolve) => (release = resolve))
  return { opened, release }
}

/** Call once at the top of every test file that uses these fixtures. */
export const setUpHomeTests = () => {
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
}
