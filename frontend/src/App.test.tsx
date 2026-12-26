import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw/http'
import { permissions } from 'task-service-common'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ACCESS_TOKEN_KEY, APP_ID, BASE_URL, BASE_URL_AUTH, STORAGE_KEYS, THEME_MODES } from '@/constants'
import { useAlertStore, useAuthStore, useSpinnerStore, useThemeStore } from '@/stores'
import { renderApp, resetApp, server } from '@/tests'

// Every page except the login page is replaced, so these tests look only at what the app wraps around them.
vi.mock('@/pages', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/pages')>()),
  Home: () => <h1>Home page</h1>,
  Tasks: () => <h1>Tasks page</h1>,
  Calendars: () => <h1>Calendar page</h1>,
  NotificationLogs: () => <h1>Logs page</h1>,
  Members: () => <h1>Members page</h1>,
  NotFound: () => <h1>Not found page</h1>,
}))

const origin = window.location.origin
const coreUrl = (path: string) => `${origin}${BASE_URL}${path}`
const authUrl = (path: string) => `${origin}${BASE_URL_AUTH}${path}`
const LOGOUT = authUrl(`/v1/cors/platform/${APP_ID}/profile/:id/logout`)
const REFRESH = authUrl(`/v1/cors/platform/${APP_ID}/profile/:id/refresh`)
const MEMBERS = coreUrl('/v1/members')

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const membersResponse = (members: object[]) => ({
  data: members,
  metadata: { responsePageInfo: { page: 1, total: members.length } },
})
const ada = { id: '7', name: 'Ada Lovelace', email: 'ada@example.com' }

const banner = () => screen.getByRole('banner')
const navLink = (name: string) => screen.queryByRole('link', { name })

beforeEach(() => {
  resetApp()
  vi.useFakeTimers({ toFake: ['Date'] }) // only the clock; timers must stay real for MUI, MSW and user-event
  vi.setSystemTime(new Date(2026, 2, 5, 12, 0))
  server.use(http.get(MEMBERS, () => HttpResponse.json(membersResponse([ada]))))
})

afterEach(() => {
  vi.useRealTimers()
  // @ts-expect-error restoring jsdom's default of having no matchMedia
  delete window.matchMedia
})

describe('header, when signed out', () => {
  it('shows only the app name, with no navigation or logout', () => {
    renderApp('/')

    expect(within(banner()).getByRole('link', { name: 'Tasks Mgmt System' })).toHaveAttribute('href', '/')
    expect(navLink('Tasks')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Logout' })).not.toBeInTheDocument()
  })
})

describe('header, when signed in', () => {
  it("greets the user by name from the members list, with today's date", async () => {
    renderApp('/home', { signedIn: true })

    await waitFor(() => expect(banner()).toHaveTextContent('Tasks Mgmt System · Ada Lovelace · 2026-03-05'))
  })

  it.each([
    ['no permissions', {}, []],
    [permissions.tasks.read, { permissions: [permissions.tasks.read] }, ['Tasks']],
    [
      'tasks.read and members.read',
      { permissions: [permissions.tasks.read, permissions.members.read] },
      ['Tasks', 'Members'],
    ],
    [
      'calendar and logs permissions',
      { permissions: [permissions.taskInstances.read, permissions.notificationLogs.read] },
      ['Calendar', 'Logs'],
    ],
    ['super user status and no listed permissions', { isSuperUser: true }, ['Tasks', 'Calendar', 'Logs', 'Members']],
  ])('offers only the pages the user may open, with %s', (_name, options, expected) => {
    renderApp('/home', { signedIn: true, ...options })

    const [, ...navigation] = within(banner()).getAllByRole('link') // the first link is the app name
    expect(navigation.map((link) => link.textContent)).toEqual(expected)
  })

  it('opens a page from the navigation', async () => {
    const { user } = renderApp('/home', { signedIn: true, permissions: [permissions.tasks.read] })

    await user.click(screen.getByRole('link', { name: 'Tasks' }))

    expect(await screen.findByRole('heading', { name: 'Tasks page' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/tasks')
  })

  it('takes the app name link to the home page', async () => {
    const { user } = renderApp('/tasks', { signedIn: true })

    await user.click(within(banner()).getByRole('link', { name: /tasks mgmt system/i }))

    expect(await screen.findByRole('heading', { name: 'Home page' })).toBeInTheDocument()
  })

  describe('theme switch', () => {
    it('toggles between light and dark and remembers the choice for the session', async () => {
      const { user } = renderApp('/home', { signedIn: true })

      await user.click(screen.getByRole('button', { name: 'Switch to dark mode' }))

      expect(useThemeStore.getState().mode).toBe(THEME_MODES.DARK)
      expect(JSON.parse(sessionStorage.getItem(STORAGE_KEYS.THEME) ?? '{}').state.mode).toBe(THEME_MODES.DARK)
      expect(screen.getByRole('button', { name: 'Switch to light mode' })).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Switch to light mode' }))

      expect(useThemeStore.getState().mode).toBe(THEME_MODES.LIGHT)
    })
  })

  describe('logout', () => {
    const expectSignedOut = async () => {
      expect(await screen.findByRole('heading', { name: 'Sign In' })).toBeInTheDocument()
      expect(await screen.findByText('Logged out successfully!')).toBeVisible()
      expect(window.location.pathname).toBe('/')
      expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull()
      expect(useAuthStore.getState().isAuthenticated).toBe(false)
      expect(screen.queryByRole('button', { name: 'Logout' })).not.toBeInTheDocument()
    }

    it('ends the session, confirms with a toast and returns to the login page', async () => {
      let loggedOutProfile: string | readonly string[] | undefined
      server.use(
        http.get(LOGOUT, ({ params }) => {
          loggedOutProfile = params.id
          return HttpResponse.json({})
        }),
      )
      const { user } = renderApp('/home', { signedIn: true })

      await user.click(screen.getByRole('button', { name: 'Logout' }))

      await expectSignedOut()
      expect(loggedOutProfile).toBe('7')
    })

    it('still signs the user out here when the server call fails', async () => {
      server.use(http.get(LOGOUT, () => new HttpResponse(null, { status: 500 })))
      vi.spyOn(console, 'error').mockImplementation(() => {})
      const { user } = renderApp('/home', { signedIn: true })

      await user.click(screen.getByRole('button', { name: 'Logout' }))

      await expectSignedOut()
    })
  })
})

describe('header on a phone', () => {
  const stubPhoneViewport = () => {
    window.matchMedia = vi.fn((query: string) => ({
      matches: true, // every media query matches, including the "below the sm breakpoint" one
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia
  }

  const openMenu = async (user: ReturnType<typeof renderApp>['user']) => {
    await user.click(screen.getByTestId('MenuIcon')) // the icon button has no text label
  }

  it('moves the navigation, theme switch and logout into a menu', async () => {
    stubPhoneViewport()
    const { user } = renderApp('/home', { signedIn: true, permissions: [permissions.tasks.read] })
    expect(screen.queryByRole('button', { name: 'Logout' })).not.toBeInTheDocument()

    await openMenu(user)

    expect(await screen.findByRole('menuitem', { name: 'Tasks' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Switch to Dark Mode' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Logout' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Members' })).not.toBeInTheDocument()
  })

  it('opens a page from the menu', async () => {
    stubPhoneViewport()
    server.use(http.get(LOGOUT, () => HttpResponse.json({})))
    const { user } = renderApp('/home', { signedIn: true, permissions: [permissions.tasks.read] })

    await openMenu(user)
    await user.click(await screen.findByRole('menuitem', { name: 'Tasks' }))

    expect(await screen.findByRole('heading', { name: 'Tasks page' })).toBeInTheDocument()
  })

  it('logs out from the menu', async () => {
    stubPhoneViewport()
    server.use(http.get(LOGOUT, () => HttpResponse.json({})))
    const { user } = renderApp('/home', { signedIn: true })

    await openMenu(user)
    await user.click(await screen.findByRole('menuitem', { name: 'Logout' }))

    expect(await screen.findByRole('heading', { name: 'Sign In' })).toBeInTheDocument()
  })
})

describe('footer', () => {
  it('shows the copyright year and app name on every page', () => {
    renderApp('/')

    expect(screen.getByText(/©\s*2026/)).toBeInTheDocument()
  })
})

describe('global toast', () => {
  it('shows a message from anywhere in the app and can be dismissed', async () => {
    const { user } = renderApp('/')

    act(() => useAlertStore.getState().showAlert('success', 'All saved'))
    expect(await screen.findByText('All saved')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Close' }))

    expect(screen.queryByText('All saved')).not.toBeInTheDocument()
  })

  describe('when a message follows another', () => {
    const show = (text: string) => act(() => useAlertStore.getState().showAlert('success', text))
    const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

    beforeEach(() => {
      vi.useFakeTimers()
    })

    afterEach(() => {
      act(() => useAlertStore.getState().resetAlertState())
      vi.useRealTimers()
    })

    it('keeps the new one when the old one was only just dismissed', async () => {
      renderApp('/')
      show('First')
      fireEvent.click(screen.getByRole('button', { name: 'Close' }))
      show('Second')

      await wait(9_000)
      expect(screen.getByText('Second')).toBeInTheDocument()

      await wait(1_000)
      expect(screen.queryByText('Second')).not.toBeInTheDocument()
    })

    it.each(['Second', 'First'])('shows it for its full time when it replaces an open one (%s)', async (text) => {
      renderApp('/')
      show('First')
      await wait(9_000)
      show(text)

      await wait(9_000)
      expect(screen.getByText(text)).toBeInTheDocument()

      await wait(1_000)
      expect(screen.queryByText(text)).not.toBeInTheDocument()
    })
  })

  it('shows nothing when there is no message', () => {
    renderApp('/')

    expect(screen.queryByText('All saved')).not.toBeInTheDocument()
    expect(useAlertStore.getState().isOpen).toBe(false)
  })
})

describe('global spinner', () => {
  it('is hidden until the app is busy, then shown, then hidden again', async () => {
    renderApp('/')
    const spinner = () => screen.getByRole('progressbar', { hidden: true })
    expect(spinner()).not.toBeVisible()

    act(() => useSpinnerStore.getState().showSpinner())
    await waitFor(() => expect(spinner()).toBeVisible())

    act(() => useSpinnerStore.getState().hideSpinner())
    await waitFor(() => expect(spinner()).not.toBeVisible())
  })
})

// The members list needs a session. Asking for it on the login page would be answered with 401 and greet the visitor
// with a red "Unauthorized - Please login again" toast.
describe('a signed-out visitor', () => {
  const backendThatRequiresASession = () => {
    const calls = { members: 0, refresh: 0 }
    server.use(
      http.get(MEMBERS, () => {
        calls.members += 1
        return new HttpResponse(null, { status: 401 })
      }),
      http.get(REFRESH, () => {
        calls.refresh += 1
        return new HttpResponse(null, { status: 401 })
      }),
    )
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'log').mockImplementation(() => {})
    return calls
  }

  it('is not shown an "Unauthorized" error on arriving at the login page', async () => {
    backendThatRequiresASession()
    renderApp('/')
    await screen.findByRole('heading', { name: 'Sign In' })

    await sleep(300)

    expect(screen.queryByText('Unauthorized - Please login again')).not.toBeInTheDocument()
  })

  it('does not cause any requests that need a session', async () => {
    const calls = backendThatRequiresASession()
    renderApp('/')
    await screen.findByRole('heading', { name: 'Sign In' })

    await sleep(300)

    expect(calls).toEqual({ members: 0, refresh: 0 })
  })

  it('gets the members loaded once signed in', async () => {
    let requests = 0
    server.use(
      http.get(MEMBERS, () => {
        requests += 1
        return HttpResponse.json(membersResponse([ada]))
      }),
    )
    renderApp('/')
    await screen.findByRole('heading', { name: 'Sign In' })
    expect(requests).toBe(0)

    act(() => {
      useAuthStore.setState({ isAuthenticated: true })
    })

    await waitFor(() => expect(requests).toBe(1))
  })
})
