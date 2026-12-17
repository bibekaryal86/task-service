import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'

import { Header } from './Header'

const mockState = vi.hoisted(() => ({
  mode: 'light' as string,
  toggleTheme: vi.fn(),
  showAlert: vi.fn(),
  isAuthenticated: true,
  authToken: null as {
    isSuperUser: boolean
    permissions: { permissionName: string }[]
    profile: { id: number }
  } | null,
  logout: vi.fn(),
  isMobile: false,
  memberName: 'John Doe',
  formattedDate: '14 Dec 2026',
  getMember: vi.fn(),
  formatDate: vi.fn(),
  getNumber: vi.fn(),
}))

vi.mock('@/stores', () => ({
  useThemeStore: () => ({ mode: mockState.mode, toggleTheme: mockState.toggleTheme }),
  useAlertStore: () => ({ showAlert: mockState.showAlert }),
  useAuthStore: () => ({
    authToken: mockState.authToken,
    isAuthenticated: mockState.isAuthenticated,
    logout: mockState.logout,
  }),
  useMobileStore: () => ({ isMobile: mockState.isMobile }),
}))

vi.mock('@/routes', () => ({
  routes: [
    {
      path: '/home',
      label: 'Home',
      isNavigationItem: true,
      permissionName: 'view_home',
      icon: '🏠',
      component: () => null,
      isProtected: true,
    },
    {
      path: '/tasks',
      label: 'Tasks',
      isNavigationItem: true,
      permissionName: 'view_tasks',
      icon: '📋',
      component: () => null,
      isProtected: true,
    },
    {
      path: '/admin',
      label: 'Admin',
      isNavigationItem: true,
      permissionName: 'view_admin',
      icon: '⚙️',
      component: () => null,
      isProtected: true,
    },
    {
      path: '/login',
      label: 'Login',
      isNavigationItem: false,
      permissionName: 'view_login',
      icon: '',
      component: () => null,
      isProtected: false,
    },
  ],
}))

vi.mock('@/contexts', () => ({
  useMembers: () => ({
    getMember: (id: unknown) => {
      mockState.getMember(id)
      return { member: { name: mockState.memberName } }
    },
  }),
}))

vi.mock('@/utils', () => ({
  formatDate: (...args: unknown[]) => {
    mockState.formatDate(...args)
    return mockState.formattedDate
  },
  getNumber: (value: unknown) => {
    mockState.getNumber(value)
    return typeof value === 'number' ? value : Number(value ?? 0)
  },
}))

function LocationDisplay() {
  const { pathname } = useLocation()
  return <div data-testid='location'>{pathname}</div>
}

function renderHeader(initialPath = '/home') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <LocationDisplay />
      <Header />
    </MemoryRouter>,
  )
}

// Title is the only link with href="/". Its textContent is
// "Tasks Mgmt System · John Doe · 14 Dec 2026" when authenticated,
// so exact getByText('Tasks Mgmt System') no longer matches.
function getTitleLink() {
  return document.querySelector('a[href="/"]') as HTMLElement
}

describe('Header', () => {
  let user: ReturnType<typeof userEvent.setup>

  beforeEach(() => {
    user = userEvent.setup()
    mockState.mode = 'light'
    mockState.isAuthenticated = true
    mockState.isMobile = false
    mockState.memberName = 'John Doe'
    mockState.formattedDate = '14 Dec 2026'
    mockState.authToken = {
      isSuperUser: false,
      permissions: [{ permissionName: 'view_home' }, { permissionName: 'view_tasks' }],
      profile: { id: 42 },
    }
    vi.clearAllMocks()
  })

  it('renders the full title with member name and date on desktop when authenticated', () => {
    renderHeader()
    const title = getTitleLink()
    expect(title).toHaveTextContent('Tasks Mgmt System')
    expect(title).toHaveTextContent('John Doe')
    expect(title).toHaveTextContent('14 Dec 2026')
    expect(title).toHaveAttribute('href', '/')
  })

  it('renders the short title with member name and date on mobile when authenticated', () => {
    mockState.isMobile = true
    renderHeader()
    const title = getTitleLink()
    expect(title).toHaveTextContent('Tasks')
    expect(title).not.toHaveTextContent('Tasks Mgmt System')
    expect(title).toHaveTextContent('John Doe')
    expect(title).toHaveTextContent('14 Dec 2026')
  })

  it('does not show member name or date in the title when unauthenticated', () => {
    mockState.isAuthenticated = false
    mockState.authToken = null
    renderHeader()
    const title = getTitleLink()
    expect(title).toHaveTextContent('Tasks Mgmt System')
    expect(title).not.toHaveTextContent('John Doe')
    expect(title).not.toHaveTextContent('14 Dec 2026')
  })

  it('looks up the member from the profile id and formats today', () => {
    renderHeader()
    expect(mockState.getNumber).toHaveBeenCalledWith(42)
    expect(mockState.getMember).toHaveBeenCalledWith(42)
    expect(mockState.formatDate).toHaveBeenCalled()
  })

  it('hides navigation, theme toggle and logout when unauthenticated', () => {
    mockState.isAuthenticated = false
    mockState.authToken = null
    renderHeader()
    expect(getTitleLink()).toHaveTextContent('Tasks Mgmt System')
    expect(screen.queryByText('Home')).not.toBeInTheDocument()
    expect(screen.queryByText('Tasks')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Logout' })).not.toBeInTheDocument()
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
  })

  it('shows only permitted navigation items on desktop', () => {
    renderHeader()
    expect(screen.getByText('Home')).toBeInTheDocument()
    expect(screen.getByText('Tasks')).toBeInTheDocument()
    expect(screen.queryByText('Admin')).not.toBeInTheDocument()
    expect(screen.queryByText('Login')).not.toBeInTheDocument()
  })

  it('shows only items matching a single permission', () => {
    mockState.authToken = {
      isSuperUser: false,
      permissions: [{ permissionName: 'view_home' }],
      profile: { id: 42 },
    }
    renderHeader()
    expect(screen.getByText('Home')).toBeInTheDocument()
    expect(screen.queryByText('Tasks')).not.toBeInTheDocument()
    expect(screen.queryByText('Admin')).not.toBeInTheDocument()
  })

  it('shows all navigation items for a superuser', () => {
    mockState.authToken = { isSuperUser: true, permissions: [], profile: { id: 42 } }
    renderHeader()
    expect(screen.getByText('Home')).toBeInTheDocument()
    expect(screen.getByText('Tasks')).toBeInTheDocument()
    expect(screen.getByText('Admin')).toBeInTheDocument()
  })

  it('highlights the current route on desktop', () => {
    renderHeader('/tasks')
    // Desktop nav Button uses component={Link}, so it renders as <a>, not <button>.
    const tasksButton = screen.getByText('Tasks').closest('a') as HTMLElement
    const homeButton = screen.getByText('Home').closest('a') as HTMLElement
    expect(tasksButton).toHaveClass('MuiButton-outlined')
    expect(homeButton).not.toHaveClass('MuiButton-outlined')
  })

  it('navigates when a desktop nav item is clicked', async () => {
    renderHeader('/home')
    await user.click(screen.getByText('Tasks'))
    expect(screen.getByTestId('location')).toHaveTextContent('/tasks')
  })

  it('shows Light label and unchecked switch in light mode', () => {
    mockState.mode = 'light'
    renderHeader()
    expect(screen.getByText('Light')).toBeInTheDocument()
    expect(screen.getByRole('switch')).not.toBeChecked()
  })

  it('shows Dark label and checked switch in dark mode', () => {
    mockState.mode = 'dark'
    renderHeader()
    expect(screen.getByText('Dark')).toBeInTheDocument()
    expect(screen.getByRole('switch')).toBeChecked()
  })

  it('toggles theme via the Switch on desktop', async () => {
    renderHeader()
    await user.click(screen.getByRole('switch'))
    expect(mockState.toggleTheme).toHaveBeenCalledTimes(1)
  })

  it('toggles theme via the theme IconButton on desktop', async () => {
    renderHeader()
    await user.click(screen.getByRole('button', { name: /Switch to dark mode/i }))
    expect(mockState.toggleTheme).toHaveBeenCalledTimes(1)
  })

  it('logs out, shows an alert and navigates to /', async () => {
    renderHeader('/home')
    await user.click(screen.getByRole('button', { name: 'Logout' }))
    await waitFor(() => {
      expect(mockState.logout).toHaveBeenCalledTimes(1)
      expect(mockState.showAlert).toHaveBeenCalledWith('success', 'Logged out successfully!')
    })
    expect(screen.getByTestId('location')).toHaveTextContent('/')
  })

  it('does not log out when unauthenticated', async () => {
    mockState.isAuthenticated = false
    mockState.authToken = null
    renderHeader()
    expect(screen.queryByRole('button', { name: 'Logout' })).not.toBeInTheDocument()
    expect(mockState.logout).not.toHaveBeenCalled()
  })

  describe('mobile', () => {
    beforeEach(() => {
      mockState.isMobile = true
    })

    it('shows a hamburger menu button on mobile', () => {
      renderHeader()
      expect(screen.getByTestId('MenuIcon')).toBeInTheDocument()
    })

    it('does not show shortcut buttons on mobile, only the hamburger', () => {
      renderHeader()
      // The mobile Box with Tasks / theme / logout IconButtons was removed.
      // Only the hamburger exists until the menu is opened.
      expect(screen.getByTestId('MenuIcon')).toBeInTheDocument()
      expect(screen.queryByTestId('ReceiptIcon')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Dark Mode' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Logout' })).not.toBeInTheDocument()
    })

    it('opens the mobile menu with nav items, theme and logout', async () => {
      renderHeader()
      const hamburger = screen.getByTestId('MenuIcon').closest('button') as HTMLElement
      await user.click(hamburger)
      expect(await screen.findByRole('menuitem', { name: /Home/ })).toBeInTheDocument()
      expect(screen.getByRole('menuitem', { name: /Tasks/ })).toBeInTheDocument()
      expect(screen.getByRole('menuitem', { name: /Switch to Dark Mode/ })).toBeInTheDocument()
      expect(screen.getByRole('menuitem', { name: /Logout/ })).toBeInTheDocument()
      expect(screen.queryByRole('menuitem', { name: /Admin/ })).not.toBeInTheDocument()
    })

    it('toggles theme from the mobile menu and closes it', async () => {
      renderHeader()
      const hamburger = screen.getByTestId('MenuIcon').closest('button') as HTMLElement
      await user.click(hamburger)
      await user.click(await screen.findByRole('menuitem', { name: /Switch to Dark Mode/ }))
      expect(mockState.toggleTheme).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('menuitem', { name: /Home/ })).not.toBeInTheDocument()
    })

    it('navigates from the mobile menu and closes it', async () => {
      renderHeader('/home')
      const hamburger = screen.getByTestId('MenuIcon').closest('button') as HTMLElement
      await user.click(hamburger)
      await user.click(await screen.findByRole('menuitem', { name: /Tasks/ }))
      expect(screen.getByTestId('location')).toHaveTextContent('/tasks')
      expect(screen.queryByRole('menuitem', { name: /Home/ })).not.toBeInTheDocument()
    })

    it('logs out from the mobile menu', async () => {
      renderHeader('/home')
      const hamburger = screen.getByTestId('MenuIcon').closest('button') as HTMLElement
      await user.click(hamburger)
      await user.click(await screen.findByRole('menuitem', { name: /Logout/ }))
      await waitFor(() => {
        expect(mockState.logout).toHaveBeenCalledTimes(1)
        expect(mockState.showAlert).toHaveBeenCalledWith('success', 'Logged out successfully!')
      })
    })
  })
})
