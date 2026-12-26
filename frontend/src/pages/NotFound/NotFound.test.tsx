import { screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw/http'
import { beforeEach, describe, expect, it } from 'vitest'

import { BASE_URL } from '@/constants'
import { renderApp, resetApp, server } from '@/tests'

const UNKNOWN = '/no-such-page'

beforeEach(() => {
  resetApp()
  server.use(
    http.get(`${window.location.origin}${BASE_URL}/v1/*`, () =>
      HttpResponse.json({ data: [], metadata: { responsePageInfo: { totalPages: 0 } } }),
    ),
  )
})

describe('an address that does not exist', () => {
  it.each([true, false])('says so (signed in: %s)', async (signedIn) => {
    renderApp(UNKNOWN, { signedIn })

    expect(await screen.findByRole('heading', { name: 'Page Not Found' })).toBeInTheDocument()
    expect(window.location.pathname).toBe(UNKNOWN)
  })

  it.each([
    [true, '/home'],
    [false, '/'],
  ])('leads home (signed in: %s, to %s)', async (signedIn, home) => {
    const { user } = renderApp(UNKNOWN, { signedIn })

    await user.click(await screen.findByRole('link', { name: 'Go Home' }))

    expect(screen.queryByRole('heading', { name: 'Page Not Found' })).not.toBeInTheDocument()
    expect(window.location.pathname).toBe(home)
  })

  it('leads back to the page before it', async () => {
    window.history.pushState({}, '', '/members')
    const { user } = renderApp(UNKNOWN, { signedIn: true })

    await user.click(await screen.findByRole('button', { name: 'Go Back' }))

    expect(await screen.findByRole('heading', { name: 'Members' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/members')
  })
})
