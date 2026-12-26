import { screen, waitFor } from '@testing-library/react'
import type userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw/http'
import { permissions } from 'task-service-common'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ACCESS_TOKEN_KEY, APP_ID, BASE_URL, BASE_URL_AUTH } from '@/constants'
import { useAlertStore, useAuthStore } from '@/stores'
import { renderApp, resetApp, testAuthToken, server } from '@/tests'

// The sign-in page is rendered inside the real app: router, auth store, API client, global toast and header.
// Only the page that sign-in navigates to is replaced, so these tests do not depend on what the home page loads.
vi.mock('@/pages', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/pages')>()),
  Home: () => <h1>Home page</h1>,
}))

type User = ReturnType<typeof userEvent.setup>

const origin = window.location.origin
const authUrl = (path: string) => `${origin}${BASE_URL_AUTH}${path}`
const coreUrl = (path: string) => `${origin}${BASE_URL}${path}`

const LOGIN = authUrl(`/v1/cors/platform/${APP_ID}/login`)
const REFRESH = authUrl(`/v1/cors/platform/${APP_ID}/profile/:id/refresh`)
const RESET_INIT = coreUrl(`/v1/auth/platform/${APP_ID}/reset_init`)
const RESET = coreUrl(`/v1/auth/platform/${APP_ID}/reset`)

const loginResponse = () => ({
  authToken: testAuthToken({ permissions: [permissions.tasks.read] }),
  accessToken: 'tok-123',
})
const errorBody = (errMsg: string) => ({ responseMetadata: { responseStatusInfo: { errMsg } } })
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const heading = (name: string) => screen.getByRole('heading', { name })
const username = () => screen.getByLabelText(/username/i)
const password = () => screen.getByLabelText(/^password/i)
const resetEmail = () => screen.getByLabelText(/^email/i)

const signInWith = async (user: User, email = 'ada@example.com', pw = 'correct-horse') => {
  await user.type(username(), email)
  await user.type(password(), pw)
  await user.click(screen.getByRole('button', { name: 'Sign In' }))
}

const openResetRequest = async (user: User) => {
  await user.click(screen.getByRole('button', { name: /need to reset your account/i }))
}

// A request the test can hold open, to look at the page while it is busy.
const gate = () => {
  let release!: () => void
  const opened = new Promise<void>((resolve) => (release = resolve))
  return { opened, release }
}

beforeEach(() => {
  resetApp()
  server.use(
    http.get(coreUrl('/v1/members'), () =>
      HttpResponse.json({ data: [], metadata: { responsePageInfo: { totalPages: 1 } } }),
    ),
  )
})

describe('sign in', () => {
  it('shows the sign-in form', () => {
    renderApp('/')

    expect(heading('Sign In')).toBeInTheDocument()
    expect(screen.getByText('Welcome to Tasks Mgmt System')).toBeInTheDocument()
    expect(username()).toHaveValue('')
    expect(password()).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Sign In' })).toBeEnabled()
    expect(screen.getByRole('button', { name: /need to reset your account/i })).toBeInTheDocument()
  })

  it('signs in, stores the session, confirms with a toast and opens the home page', async () => {
    let body: unknown
    server.use(
      http.post(LOGIN, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json(loginResponse())
      }),
    )
    const { user } = renderApp('/')

    await signInWith(user, 'ada@example.com', 'correct-horse')

    expect(await screen.findByRole('heading', { name: 'Home page' })).toBeInTheDocument()
    expect(body).toEqual({ email: 'ada@example.com', password: 'correct-horse' })
    expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBe('tok-123')
    expect(useAuthStore.getState().isAuthenticated).toBe(true)
    expect(window.location.pathname).toBe('/home')
    expect(await screen.findByText('Login successful!')).toBeVisible()
  })

  it('shows the signed-in header once sign-in completes', async () => {
    server.use(http.post(LOGIN, () => HttpResponse.json(loginResponse())))
    const { user } = renderApp('/')

    await signInWith(user)

    expect(await screen.findByRole('link', { name: 'Tasks' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Logout' })).toBeInTheDocument()
  })

  it('is busy while the request is in flight: fields and the reset link are disabled', async () => {
    const hold = gate()
    server.use(
      http.post(LOGIN, async () => {
        await hold.opened
        return HttpResponse.json(loginResponse())
      }),
    )
    const { user } = renderApp('/')

    await signInWith(user)

    await waitFor(() => expect(username()).toBeDisabled())
    expect(password()).toBeDisabled()
    expect(screen.getByRole('button', { name: /need to reset your account/i })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Sign In' })).not.toBeInTheDocument() // replaced by a progress indicator

    hold.release()
    expect(await screen.findByRole('heading', { name: 'Home page' })).toBeInTheDocument()
  })

  it('does not send anything when the form is empty', async () => {
    let requests = 0
    server.use(
      http.post(LOGIN, () => {
        requests += 1
        return HttpResponse.json(loginResponse())
      }),
    )
    const { user } = renderApp('/')

    await user.click(screen.getByRole('button', { name: 'Sign In' }))
    await sleep(50)

    expect(requests).toBe(0)
    expect(heading('Sign In')).toBeInTheDocument()
  })

  it('reports a problem, and does not claim success, when the response has no access token', async () => {
    server.use(http.post(LOGIN, () => HttpResponse.json({ ...loginResponse(), accessToken: '' })))
    const { user } = renderApp('/')

    await signInWith(user)

    expect(await screen.findByText('Login failed! Please try again.')).toBeVisible()
    expect(screen.queryByText('Login successful!')).not.toBeInTheDocument()
    expect(heading('Sign In')).toBeInTheDocument()
    expect(useAuthStore.getState().isAuthenticated).toBe(false)
  })

  describe('when the credentials are rejected', () => {
    beforeEach(() => {
      server.use(http.post(LOGIN, () => HttpResponse.json(errorBody('Invalid username or password'), { status: 401 })))
    })

    it('shows the reason, stores no session, and stays on the sign-in page with the form still filled in', async () => {
      const { user } = renderApp('/')

      await signInWith(user, 'ada@example.com', 'wrong')

      expect(await screen.findByText('Invalid username or password')).toBeVisible()
      expect(heading('Sign In')).toBeInTheDocument()
      expect(window.location.pathname).toBe('/')
      expect(username()).toHaveValue('ada@example.com')
      expect(password()).toHaveValue('wrong')
      expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull()
      expect(useAuthStore.getState().isAuthenticated).toBe(false)
    })

    it('lets the user try again', async () => {
      const { user } = renderApp('/')

      await signInWith(user, 'ada@example.com', 'wrong')
      await waitFor(() => expect(password()).toBeEnabled())

      server.use(http.post(LOGIN, () => HttpResponse.json(loginResponse())))
      await user.clear(password())
      await user.type(password(), 'correct-horse')
      await user.click(screen.getByRole('button', { name: 'Sign In' }))

      expect(await screen.findByRole('heading', { name: 'Home page' })).toBeInTheDocument()
    })

    it('does not try to refresh a session that does not exist', async () => {
      let refreshes = 0
      server.use(
        http.get(REFRESH, () => {
          refreshes += 1
          return new HttpResponse(null, { status: 401 })
        }),
      )
      const { user } = renderApp('/')

      await signInWith(user)
      await screen.findByText('Invalid username or password')
      await sleep(100)

      expect(refreshes).toBe(0)
    })
  })
})

describe('notices from email links', () => {
  it.each([
    [
      'true',
      'Profile Validated Successfully!',
      'Your account has been verified. Please login to continue using the application',
    ],
    ['false', 'Profile could not be validated!', 'Your account could not be verified. Please try again.'],
  ])('shows the outcome when is_validated=%s', (value, title, detail) => {
    renderApp(`/?is_validated=${value}`)

    expect(screen.getByText(title)).toBeInTheDocument()
    expect(screen.getByText(detail)).toBeInTheDocument()
    expect(heading('Sign In')).toBeInTheDocument()
  })

  it('shows nothing for an unrecognised is_validated value', () => {
    renderApp('/?is_validated=maybe')

    expect(screen.queryByText(/profile validated|could not be validated/i)).not.toBeInTheDocument()
  })

  it('can be dismissed', async () => {
    const { user } = renderApp('/?is_validated=true')

    await user.click(screen.getByRole('button', { name: 'Close' }))

    expect(screen.queryByText('Profile Validated Successfully!')).not.toBeInTheDocument()
  })

  it('does not follow the user to the reset form', async () => {
    const { user } = renderApp('/?is_validated=true')

    await openResetRequest(user)

    expect(heading('Reset Password')).toBeInTheDocument()
    expect(screen.queryByText('Profile Validated Successfully!')).not.toBeInTheDocument()
  })
})

describe('password reset request', () => {
  it('opens from the sign-in page, asking for just an email', async () => {
    const { user } = renderApp('/')

    await openResetRequest(user)

    expect(heading('Reset Password')).toBeInTheDocument()
    expect(screen.getByText('Enter your email to reset')).toBeInTheDocument()
    expect(resetEmail()).toBeInTheDocument()
    expect(screen.queryByLabelText(/new password/i)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reset Account' })).toBeInTheDocument()
  })

  it('goes back to the sign-in form', async () => {
    const { user } = renderApp('/')
    await openResetRequest(user)

    await user.click(screen.getByRole('button', { name: 'Back to Sign In' }))

    expect(heading('Sign In')).toBeInTheDocument()
  })

  it('sends the email, confirms with a toast, and returns to sign-in with the form cleared', async () => {
    let email: string | null = null
    server.use(
      http.get(RESET_INIT, ({ request }) => {
        email = new URL(request.url).searchParams.get('email')
        return HttpResponse.json({})
      }),
    )
    const { user } = renderApp('/')
    await openResetRequest(user)

    await user.type(resetEmail(), 'ada@example.com')
    await user.click(screen.getByRole('button', { name: 'Reset Account' }))

    expect(
      await screen.findByText('Password reset initiated! Please check your email for further instructions.'),
    ).toBeVisible()
    expect(email).toBe('ada@example.com')
    expect(heading('Sign In')).toBeInTheDocument()

    await openResetRequest(user)
    expect(resetEmail()).toHaveValue('')

    // That click also closed the toast, which clears its text a moment later. Wait, or it would clear the next test's toast.
    await waitFor(() => expect(useAlertStore.getState().messageText).toBeNull())
  })

  it('is busy while the request is in flight', async () => {
    const hold = gate()
    server.use(
      http.get(RESET_INIT, async () => {
        await hold.opened
        return HttpResponse.json({})
      }),
    )
    const { user } = renderApp('/')
    await openResetRequest(user)

    await user.type(resetEmail(), 'ada@example.com')
    await user.click(screen.getByRole('button', { name: 'Reset Account' }))

    await waitFor(() => expect(resetEmail()).toBeDisabled())
    expect(screen.getByRole('button', { name: 'Back to Sign In' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Reset Account' })).not.toBeInTheDocument() // now a progress indicator

    hold.release()
    expect(await screen.findByRole('heading', { name: 'Sign In' })).toBeInTheDocument()
  })

  it('shows the reason and stays on the reset form when the request fails', async () => {
    server.use(http.get(RESET_INIT, () => HttpResponse.json(errorBody('No such account'), { status: 404 })))
    const { user } = renderApp('/')
    await openResetRequest(user)

    await user.type(resetEmail(), 'nobody@example.com')
    await user.click(screen.getByRole('button', { name: 'Reset Account' }))

    expect(await screen.findByText('No such account')).toBeVisible()
    expect(heading('Reset Password')).toBeInTheDocument()
    await waitFor(() => expect(resetEmail()).toBeEnabled())
    expect(resetEmail()).toHaveValue('nobody@example.com')
  })
})

describe('password reset completion', () => {
  const newPassword = () => screen.getByLabelText(/^new password/i)
  const confirmPassword = () => screen.getByLabelText(/^confirm new password/i)

  const fillReset = async (user: User, pw: string, confirm: string) => {
    await user.type(resetEmail(), 'ada@example.com')
    await user.type(newPassword(), pw)
    await user.type(confirmPassword(), confirm)
    await user.click(screen.getByRole('button', { name: 'Reset Account' }))
  }

  it('opens from the link in the email, asking for an email and a new password', () => {
    renderApp('/?is_reset=true')

    expect(heading('Reset Password')).toBeInTheDocument()
    expect(screen.getByText('Profile Reset Started Successfully!')).toBeInTheDocument()
    expect(screen.getByText('Enter your email and new password')).toBeInTheDocument()
    expect(resetEmail()).toBeInTheDocument()
    expect(newPassword()).toBeInTheDocument()
    expect(confirmPassword()).toBeInTheDocument()
    expect(screen.getByText('Minimum 8 characters')).toBeInTheDocument()
  })

  it('keeps the password fields when the notice is dismissed', async () => {
    server.use(http.post(RESET, () => HttpResponse.json({})))
    const { user } = renderApp('/?is_reset=true')

    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByText('Profile Reset Started Successfully!')).not.toBeInTheDocument()

    await fillReset(user, 'new-password-1', 'new-password-1')
    expect(await screen.findByText(/Password reset successful/)).toBeVisible()
  })

  it('explains a failed link, and lets the user ask for a new one', async () => {
    let email: string | null = null
    server.use(
      http.get(RESET_INIT, ({ request }) => {
        email = new URL(request.url).searchParams.get('email')
        return HttpResponse.json({})
      }),
    )
    const { user } = renderApp('/?is_reset=false')

    expect(heading('Reset Password')).toBeInTheDocument()
    expect(screen.getByText('Profile could not be reset!')).toBeInTheDocument()
    expect(screen.getByText('Enter your email to reset')).toBeInTheDocument()
    expect(screen.queryByLabelText(/new password/i)).not.toBeInTheDocument()

    await user.type(resetEmail(), 'ada@example.com')
    await user.click(screen.getByRole('button', { name: 'Reset Account' }))

    expect(await screen.findByText(/Password reset initiated!/)).toBeVisible()
    expect(email).toBe('ada@example.com')
    expect(heading('Sign In')).toBeInTheDocument()
    expect(screen.queryByText('Profile could not be reset!')).not.toBeInTheDocument()
  })

  describe('validation, before anything is sent', () => {
    let requests = 0
    beforeEach(() => {
      requests = 0
      server.use(
        http.post(RESET, () => {
          requests += 1
          return HttpResponse.json({})
        }),
      )
    })

    it('rejects passwords that do not match, until they are corrected', async () => {
      const { user } = renderApp('/?is_reset=true')

      await fillReset(user, 'long-enough-1', 'long-enough-2')

      expect(await screen.findByText('Passwords do not match.')).toBeVisible()
      expect(requests).toBe(0)

      await user.clear(confirmPassword())
      expect(screen.queryByText('Passwords do not match.')).not.toBeInTheDocument()
      await user.type(confirmPassword(), 'long-enough-1')
      await user.click(screen.getByRole('button', { name: 'Reset Account' }))

      expect(await screen.findByText(/Password reset successful/)).toBeVisible()
      expect(requests).toBe(1)
    })

    it('rejects a password one character short of the minimum', async () => {
      const { user } = renderApp('/?is_reset=true')

      await fillReset(user, '1234567', '1234567')

      expect(await screen.findByText('Password must be at least 8 characters long.')).toBeVisible()
      expect(requests).toBe(0)
    })

    it('accepts a password of exactly 8 characters', async () => {
      const { user } = renderApp('/?is_reset=true')

      await fillReset(user, '12345678', '12345678')

      expect(await screen.findByText(/Password reset successful/)).toBeVisible()
      expect(requests).toBe(1)
    })
  })

  it('sets the new password, confirms with a toast and returns to sign-in', async () => {
    let body: unknown
    server.use(
      http.post(RESET, async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({})
      }),
    )
    const { user } = renderApp('/?is_reset=true')

    await fillReset(user, 'new-password-1', 'new-password-1')

    expect(await screen.findByText('Password reset successful! Please login with your new password.')).toBeVisible()
    expect(body).toEqual({ email: 'ada@example.com', password: 'new-password-1' })
    expect(heading('Sign In')).toBeInTheDocument()
    expect(screen.queryByText('Profile Reset Started Successfully!')).not.toBeInTheDocument()
  })

  it('shows the reason and stays on the form when the server rejects the reset', async () => {
    server.use(http.post(RESET, () => HttpResponse.json(errorBody('Reset link expired'), { status: 400 })))
    const { user } = renderApp('/?is_reset=true')

    await fillReset(user, 'new-password-1', 'new-password-1')

    expect(await screen.findByText('Reset link expired')).toBeVisible()
    expect(heading('Reset Password')).toBeInTheDocument()
  })

  it('clears the notice when going back to sign-in', async () => {
    const { user } = renderApp('/?is_reset=true')

    await user.click(screen.getByRole('button', { name: 'Back to Sign In' }))

    expect(heading('Sign In')).toBeInTheDocument()
    expect(screen.queryByText('Profile Reset Started Successfully!')).not.toBeInTheDocument()
  })
})
