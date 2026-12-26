import { act, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { Routes } from '@/components'
import { useAuthStore } from '@/stores'

// The guard is what is under test, so each page is replaced by a heading that names it. The real route table is used.
vi.mock('@/pages', () => ({
  Login: () => <h1>Login page</h1>,
  Home: () => <h1>Home page</h1>,
  Tasks: () => <h1>Tasks page</h1>,
  Calendars: () => <h1>Calendar page</h1>,
  NotificationLogs: () => <h1>Logs page</h1>,
  Members: () => <h1>Members page</h1>,
  NotFound: () => <h1>Not found page</h1>,
}))

const CurrentPath = () => <p data-testid='path'>{useLocation().pathname}</p>

const renderAt = (path: string, { signedIn }: { signedIn: boolean }) => {
  useAuthStore.setState({ isAuthenticated: signedIn })
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes />
      <CurrentPath />
    </MemoryRouter>,
  )
}

const page = (name: string) => screen.getByRole('heading', { name })
const path = () => screen.getByTestId('path').textContent

const protectedPages = [
  ['/home', 'Home page'],
  ['/tasks', 'Tasks page'],
  ['/calendar', 'Calendar page'],
  ['/logs', 'Logs page'],
  ['/members', 'Members page'],
]

beforeEach(() => {
  useAuthStore.setState(useAuthStore.getInitialState(), true)
  localStorage.clear()
})

describe('when signed out', () => {
  it('shows the login page at /', () => {
    renderAt('/', { signedIn: false })

    expect(page('Login page')).toBeInTheDocument()
    expect(path()).toBe('/')
  })

  it.each(protectedPages)('sends %s back to the login page', (target) => {
    renderAt(target, { signedIn: false })

    expect(page('Login page')).toBeInTheDocument()
    expect(path()).toBe('/')
  })

  it('shows the not-found page for an unknown address, without redirecting', () => {
    renderAt('/nope', { signedIn: false })

    expect(page('Not found page')).toBeInTheDocument()
    expect(path()).toBe('/nope')
  })
})

describe('when signed in', () => {
  it('sends / on to the home page instead of the login page', () => {
    renderAt('/', { signedIn: true })

    expect(page('Home page')).toBeInTheDocument()
    expect(path()).toBe('/home')
  })

  it.each(protectedPages)('shows %s', (target, heading) => {
    renderAt(target, { signedIn: true })

    expect(page(heading)).toBeInTheDocument()
    expect(path()).toBe(target)
  })

  it('shows the not-found page for an unknown address', () => {
    renderAt('/nope', { signedIn: true })

    expect(page('Not found page')).toBeInTheDocument()
    expect(path()).toBe('/nope')
  })
})

describe('when the session changes while a page is open', () => {
  it('sends the user to the login page on sign-out', () => {
    renderAt('/tasks', { signedIn: true })
    expect(page('Tasks page')).toBeInTheDocument()

    act(() => {
      useAuthStore.setState({ isAuthenticated: false })
    })

    expect(page('Login page')).toBeInTheDocument()
    expect(path()).toBe('/')
  })

  it('sends the user on to the home page on sign-in', () => {
    renderAt('/', { signedIn: false })
    expect(page('Login page')).toBeInTheDocument()

    act(() => {
      useAuthStore.setState({ isAuthenticated: true })
    })

    expect(page('Home page')).toBeInTheDocument()
    expect(path()).toBe('/home')
  })
})
