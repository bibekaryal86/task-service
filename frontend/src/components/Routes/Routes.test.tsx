import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'

import { Routes } from './Routes'

const mockAuth = vi.hoisted(() => ({ isAuthenticated: false }))

vi.mock('@/stores', () => ({
  useAuthStore: () => ({ isAuthenticated: mockAuth.isAuthenticated }),
}))

vi.mock('@/routes', () => ({
  routes: [
    { path: '/', component: () => <div>Login Page</div>, isProtected: false },
    { path: '/home', component: () => <div>Home Page</div>, isProtected: true },
    { path: '/public', component: () => <div>Public Page</div>, isProtected: false },
  ],
}))

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes />
    </MemoryRouter>,
  )
}

describe('Routes', () => {
  beforeEach(() => {
    mockAuth.isAuthenticated = false
  })

  it('renders the login page at / when unauthenticated', () => {
    renderAt('/')
    expect(screen.getByText('Login Page')).toBeInTheDocument()
  })

  it('redirects unauthenticated users from a protected route to /', () => {
    renderAt('/home')
    expect(screen.getByText('Login Page')).toBeInTheDocument()
    expect(screen.queryByText('Home Page')).not.toBeInTheDocument()
  })

  it('redirects authenticated users from / to /home', () => {
    mockAuth.isAuthenticated = true
    renderAt('/')
    expect(screen.getByText('Home Page')).toBeInTheDocument()
    expect(screen.queryByText('Login Page')).not.toBeInTheDocument()
  })

  it('renders a protected route when authenticated', () => {
    mockAuth.isAuthenticated = true
    renderAt('/home')
    expect(screen.getByText('Home Page')).toBeInTheDocument()
  })

  it('renders a public route when unauthenticated', () => {
    renderAt('/public')
    expect(screen.getByText('Public Page')).toBeInTheDocument()
  })

  it('renders a public route when authenticated', () => {
    mockAuth.isAuthenticated = true
    renderAt('/public')
    expect(screen.getByText('Public Page')).toBeInTheDocument()
  })
})
