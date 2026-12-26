import { http, HttpResponse } from 'msw/http'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { authService } from './authService'
import { membersService } from './membersService'
import { notificationLogsService } from './notificationLogsService'
import { refService } from './refService'
import { taskInstancesService } from './taskInstancesService'
import { tasksService } from './tasksService'

import { APP_ID, BASE_URL, BASE_URL_AUTH } from '@/constants'
import { server } from '@/tests'

// Contract tests for the service layer. Each call goes through the real axios helper and interceptors, and MSW records
// what actually goes over the wire: method, path, query, body and Authorization header. Services are thin wrappers, so
// the realistic bugs are a wrong URL, a wrong verb, a missing noAuth flag or a mis-shaped body, all of which compile.
// DTO shapes are irrelevant to routing, so request payloads are cast with `as never`.

const mocks = vi.hoisted(() => ({
  getAccessToken: vi.fn<() => string | null>(),
  showSpinner: vi.fn(),
  hideSpinner: vi.fn(),
  showAlert: vi.fn(),
  refreshTokens: vi.fn<() => Promise<boolean>>(),
}))

vi.mock('@/stores', () => ({
  getAccessToken: mocks.getAccessToken,
  useSpinnerStore: { getState: () => ({ showSpinner: mocks.showSpinner, hideSpinner: mocks.hideSpinner }) },
  useAlertStore: { getState: () => ({ showAlert: mocks.showAlert }) },
  useAuthStore: { getState: () => ({ refreshTokens: mocks.refreshTokens }) },
}))

const RESPONSE = { echoed: true }
const TOKEN = 'access-token'
const payload = { title: 'x', nested: { n: 1 } } as never

interface Seen {
  method: string
  pathname: string
  searchParams: URLSearchParams
  body: unknown
  authorization: string | null
  headers: Headers
  credentials: string
}

let seen: Seen

beforeEach(() => {
  vi.resetAllMocks()
  mocks.getAccessToken.mockReturnValue(TOKEN)
  seen = undefined as unknown as Seen

  server.use(
    http.all('*', async ({ request }) => {
      const url = new URL(request.url)
      const text = await request.text()
      seen = {
        method: request.method,
        pathname: url.pathname,
        searchParams: url.searchParams,
        body: text ? JSON.parse(text) : undefined,
        authorization: request.headers.get('authorization'),
        headers: request.headers,
        credentials: request.credentials,
      }
      return HttpResponse.json(RESPONSE)
    }),
  )
})

interface Case {
  name: string
  call: () => Promise<unknown>
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  path: string
  base?: 'core' | 'auth'
  query?: Record<string, string>
  body?: unknown
  noAuth?: boolean // true when the call must NOT send the Bearer token
  returnsVoid?: boolean // true when the service deliberately discards the response body
}

const run = (cases: Case[]) => {
  it.each(cases)('$name', async (c) => {
    const result = await c.call()

    const base = c.base === 'auth' ? BASE_URL_AUTH : BASE_URL
    expect(result).toEqual(c.returnsVoid ? undefined : RESPONSE)
    expect(seen.method).toBe(c.method)
    expect(seen.pathname).toBe(`${base}${c.path}`)
    expect(Object.fromEntries(seen.searchParams)).toEqual(c.query ?? {})
    expect(seen.body).toEqual(c.body)
    expect(seen.authorization).toBe(c.noAuth ? null : `Bearer ${TOKEN}`)
  })
}

describe('authService', () => {
  const platform = `/v1/cors/platform/${APP_ID}`

  run([
    {
      name: 'login',
      call: () => authService.login('a@b.co', 'pw'),
      method: 'POST',
      base: 'auth',
      path: `${platform}/login`,
      body: { email: 'a@b.co', password: 'pw' },
      noAuth: true,
    },
    {
      name: 'refreshToken',
      call: () => authService.refreshToken(7, 'csrf-abc'),
      method: 'GET',
      base: 'auth',
      path: `${platform}/profile/7/refresh`,
      noAuth: true,
    },
    {
      name: 'logout',
      call: () => authService.logout(7),
      method: 'GET',
      base: 'auth',
      path: `${platform}/profile/7/logout`,
      noAuth: true,
      returnsVoid: true,
    },
    {
      name: 'resetProfileInit',
      call: () => authService.resetProfileInit('a@b.co'),
      method: 'GET',
      path: `/v1/auth/platform/${APP_ID}/reset_init`,
      query: { email: 'a@b.co' },
      noAuth: true,
    },
    {
      name: 'resetProfile',
      call: () => authService.resetProfile(payload),
      method: 'POST',
      path: `/v1/auth/platform/${APP_ID}/reset`,
      body: payload,
      noAuth: true,
    },
  ])

  it('replaces {platformId} in every auth URL', async () => {
    await authService.login('a@b.co', 'pw')

    expect(seen.pathname).not.toContain('{platformId}')
    expect(seen.pathname).toContain(`/platform/${APP_ID}/`)
  })

  it('refreshToken sends the CSRF token in the x-auth-csrf header', async () => {
    await authService.refreshToken(7, 'csrf-abc')

    expect(seen.headers.get('x-auth-csrf')).toBe('csrf-abc')
  })

  it.each([
    ['login', () => authService.login('a@b.co', 'pw')],
    ['refreshToken', () => authService.refreshToken(7, 'csrf-abc')],
  ])('%s sends credentials so the refresh-token cookie is exchanged', async (_name, call) => {
    await call()

    expect(seen.credentials).toBe('include')
  })
})

describe('membersService', () => {
  run([
    {
      name: 'createMember',
      call: () => membersService.createMember(payload),
      method: 'POST',
      path: '/v1/members',
      body: payload,
    },
    {
      name: 'readMembers',
      call: () => membersService.readMembers({ page: 2, limit: 50 }),
      method: 'GET',
      path: '/v1/members',
      query: { page: '2', limit: '50' },
    },
    {
      name: 'readMember',
      call: () => membersService.readMember('m1', true),
      method: 'GET',
      path: '/v1/members/m1',
      query: { includeHistory: 'true' },
    },
    {
      name: 'updateMember',
      call: () => membersService.updateMember('m1', payload),
      method: 'PATCH',
      path: '/v1/members/m1',
      body: payload,
    },
    { name: 'deleteMember', call: () => membersService.deleteMember('m1'), method: 'DELETE', path: '/v1/members/m1' },
  ])
})

describe('notificationLogsService', () => {
  run([
    {
      name: 'readNotificationLogs with params',
      call: () => notificationLogsService.readNotificationLogs({ page: 2, limit: 10 } as never),
      method: 'GET',
      path: '/v1/notification-logs',
      query: { page: '2', limit: '10' },
    },
    {
      name: 'readNotificationLogs without params',
      call: () => notificationLogsService.readNotificationLogs(),
      method: 'GET',
      path: '/v1/notification-logs',
    },
  ])
})

describe('refService', () => {
  run([{ name: 'readTaskAreas', call: () => refService.readTaskAreas(), method: 'GET', path: '/v1/tasks/task-areas' }])
})

describe('tasksService', () => {
  run([
    {
      name: 'createTask',
      call: () => tasksService.createTask(payload),
      method: 'POST',
      path: '/v1/tasks',
      body: payload,
    },
    {
      name: 'readTasks',
      call: () => tasksService.readTasks({ page: 1, limit: 20 } as never),
      method: 'GET',
      path: '/v1/tasks',
      query: { page: '1', limit: '20' },
    },
    {
      name: 'readTask',
      call: () => tasksService.readTask('t1', { includeItems: true, historyPage: 1 } as never),
      method: 'GET',
      path: '/v1/tasks/t1',
      query: { includeItems: 'true', historyPage: '1' },
    },
    {
      name: 'updateTask',
      call: () => tasksService.updateTask('t1', payload),
      method: 'PATCH',
      path: '/v1/tasks/t1',
      body: payload,
    },
    { name: 'deleteTask', call: () => tasksService.deleteTask('t1'), method: 'DELETE', path: '/v1/tasks/t1' },
    {
      name: 'createTaskItem',
      call: () => tasksService.createTaskItem('t1', payload),
      method: 'POST',
      path: '/v1/tasks/t1/items',
      body: payload,
    },
    {
      name: 'updateTaskItem',
      call: () => tasksService.updateTaskItem('t1', 'i9', payload),
      method: 'PATCH',
      path: '/v1/tasks/t1/items/i9',
      body: payload,
    },
    {
      name: 'deleteTaskItem',
      call: () => tasksService.deleteTaskItem('t1', 'i9'),
      method: 'DELETE',
      path: '/v1/tasks/t1/items/i9',
    },
    {
      name: 'createNotificationConfig',
      call: () => tasksService.createNotificationConfig('t1', payload),
      method: 'POST',
      path: '/v1/tasks/t1/notification-configs',
      body: payload,
    },
    {
      name: 'updateNotificationConfig',
      call: () => tasksService.updateNotificationConfig('t1', 'c9', payload),
      method: 'PATCH',
      path: '/v1/tasks/t1/notification-configs/c9',
      body: payload,
    },
  ])

  // Pins how array filters reach the backend, which reads repeated keys (taskArea=a&taskArea=b) and ignores axios's
  // default, bracket notation (taskArea[]=a&taskArea[]=b). See paramsSerializer in axiosHelper.
  it('readTasks repeats the name of array params, as the server expects', async () => {
    await tasksService.readTasks({ page: 1, limit: 20, taskArea: ['kitchen', 'garden'] } as never)

    expect(seen.searchParams.getAll('taskArea')).toEqual(['kitchen', 'garden'])
  })
})

describe('taskInstancesService', () => {
  run([
    {
      name: 'createTaskInstance',
      call: () => taskInstancesService.createTaskInstance(payload),
      method: 'POST',
      path: '/v1/task-instances',
      body: payload,
    },
    {
      name: 'readTaskInstances',
      call: () => taskInstancesService.readTaskInstances({ page: 1, limit: 100, dueTo: '2026-01-22' } as never),
      method: 'GET',
      path: '/v1/task-instances',
      query: { page: '1', limit: '100', dueTo: '2026-01-22' },
    },
    {
      name: 'readTaskInstance',
      call: () => taskInstancesService.readTaskInstance('ti1', { includeItems: true } as never),
      method: 'GET',
      path: '/v1/task-instances/ti1',
      query: { includeItems: 'true' },
    },
    {
      name: 'updateTaskInstance',
      call: () => taskInstancesService.updateTaskInstance('ti1', payload),
      method: 'PATCH',
      path: '/v1/task-instances/ti1',
      body: payload,
    },
    {
      name: 'completeTaskInstance',
      call: () => taskInstancesService.completeTaskInstance('ti1', payload),
      method: 'PATCH',
      path: '/v1/task-instances/ti1/complete',
      body: payload,
    },
    {
      name: 'skipTaskInstance',
      call: () => taskInstancesService.skipTaskInstance('ti1'),
      method: 'PATCH',
      path: '/v1/task-instances/ti1/skip',
      body: {},
    },
    {
      name: 'reopenTaskInstance',
      call: () => taskInstancesService.reopenTaskInstance('ti1'),
      method: 'PATCH',
      path: '/v1/task-instances/ti1/reopen',
      body: {},
    },
    {
      name: 'deleteTaskInstance',
      call: () => taskInstancesService.deleteTaskInstance('ti1'),
      method: 'DELETE',
      path: '/v1/task-instances/ti1',
    },
    {
      name: 'notifyTaskInstance',
      call: () => taskInstancesService.notifyTaskInstance('ti1', payload),
      method: 'POST',
      path: '/v1/task-instances/ti1/notify',
      body: payload,
    },
    {
      name: 'completeTaskInstanceItem',
      call: () => taskInstancesService.completeTaskInstanceItem('ti1', 'i9'),
      method: 'PATCH',
      path: '/v1/task-instances/ti1/items/i9/complete',
      body: {},
    },
    {
      name: 'reopenTaskInstanceItem',
      call: () => taskInstancesService.reopenTaskInstanceItem('ti1', 'i9'),
      method: 'PATCH',
      path: '/v1/task-instances/ti1/items/i9/reopen',
      body: {},
    },
  ])
})
