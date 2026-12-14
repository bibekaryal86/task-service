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
  authToken: null as { isSuperUser: boolean; permissions: { permissionName: string }[] } | null,
  logout: vi.fn(),
  isMobile: false,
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

describe('Header', () => {
  let user: ReturnType<typeof userEvent.setup>

  beforeEach(() => {
    user = userEvent.setup()
    mockState.mode = 'light'
    mockState.isAuthenticated = true
    mockState.isMobile = false
    mockState.authToken = {
      isSuperUser: false,
      permissions: [{ permissionName: 'view_home' }, { permissionName: 'view_tasks' }],
    }
    vi.clearAllMocks()
  })

  it('renders the full title on desktop', () => {
    renderHeader()
    expect(screen.getByText('Tasks Mgmt System')).toBeInTheDocument()
    expect(screen.getByText('Tasks Mgmt System').closest('a')).toHaveAttribute('href', '/')
  })

  it('renders the short title on mobile', () => {
    mockState.isMobile = true
    renderHeader()
    expect(screen.getByText('Tasks')).toBeInTheDocument()
    expect(screen.queryByText('Tasks Mgmt System')).not.toBeInTheDocument()
  })

  it('hides navigation, theme toggle and logout when unauthenticated', () => {
    mockState.isAuthenticated = false
    mockState.authToken = null
    renderHeader()
    expect(screen.getByText('Tasks Mgmt System')).toBeInTheDocument()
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
    mockState.authToken = { isSuperUser: false, permissions: [{ permissionName: 'view_home' }] }
    renderHeader()
    expect(screen.getByText('Home')).toBeInTheDocument()
    expect(screen.queryByText('Tasks')).not.toBeInTheDocument()
    expect(screen.queryByText('Admin')).not.toBeInTheDocument()
  })

  it('shows all navigation items for a superuser', () => {
    mockState.authToken = { isSuperUser: true, permissions: [] }
    renderHeader()
    expect(screen.getByText('Home')).toBeInTheDocument()
    expect(screen.getByText('Tasks')).toBeInTheDocument()
    expect(screen.getByText('Admin')).toBeInTheDocument()
  })

  it('highlights the current route on desktop', () => {
    renderHeader('/tasks')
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

    it('shows Tasks, theme and logout shortcut buttons on mobile', () => {
      renderHeader()
      const tasksLinks = screen.getAllByRole('link', { name: 'Tasks' })
      expect(tasksLinks.some((el) => el.getAttribute('href') === '/tasks')).toBe(true)
      expect(screen.getByRole('button', { name: 'Dark Mode' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Logout' })).toBeInTheDocument()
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
