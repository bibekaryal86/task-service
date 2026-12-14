import { describe, expect, it, vi } from 'vitest'

import { routes } from './routes.tsx'

import { Calendars, Home, Login, Members, NotFound, NotificationLogs, Tasks } from '@/pages'

vi.mock('@/pages', () => ({
  Calendars: () => null,
  Home: () => null,
  Login: () => null,
  Members: () => null,
  NotFound: () => null,
  NotificationLogs: () => null,
  Tasks: () => null,
}))

vi.mock('@mui/icons-material/CalendarMonth', () => ({ default: () => null }))
vi.mock('@mui/icons-material/History', () => ({ default: () => null }))
vi.mock('@mui/icons-material/People', () => ({ default: () => null }))
vi.mock('@mui/icons-material/Task', () => ({ default: () => null }))

describe('routes', () => {
  it('contains every application route in the expected order', () => {
    expect(routes).toHaveLength(7)
    expect(routes.map((route) => route.path)).toEqual(['/', '/home', '/tasks', '/calendar', '/logs', '/members', '*'])
  })

  it.each([
    ['/', Login, false, false, 'Login', ''],
    ['/home', Home, true, false, 'Home', ''],
    ['/tasks', Tasks, true, true, 'Tasks', 'tasks.read'],
    ['/calendar', Calendars, true, true, 'Calendar', 'taskInstances.read'],
    ['/logs', NotificationLogs, true, true, 'Logs', 'notificationLogs.read'],
    ['/members', Members, true, true, 'Members', 'members.read'],
    ['*', NotFound, false, false, '', ''],
  ])('configures %s', (path, component, isProtected, isNavigationItem, label, permissionName) => {
    expect(routes.find((route) => route.path === path)).toMatchObject({
      component,
      isProtected,
      isNavigationItem,
      label,
      permissionName,
    })
  })

  it('uses navigation icons only for navigation routes', () => {
    for (const route of routes) {
      if (route.isNavigationItem) {
        expect(route.icon).not.toBeNull()
      } else {
        expect(route.icon).toBeNull()
      }
    }
  })
})
