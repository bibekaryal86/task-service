import { AxiosError, type AxiosResponse } from 'axios'
import type { AuthToken } from 'task-service-common'
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest'

import { getAccessToken, getCookie, removeAccessToken, setAccessToken, useAuthStore } from './useAuthStore'

import { ACCESS_TOKEN_KEY } from '@/constants'
import type { ProfilePasswordTokenResponse } from '@/types'

const mocks = vi.hoisted(() => ({
  logoutApi: vi.fn(),
  refreshTokenApi: vi.fn(),
  resetAllStores: vi.fn(),
}))

vi.mock('@/services', () => ({ authService: { logout: mocks.logoutApi, refreshToken: mocks.refreshTokenApi } }))
vi.mock('./resetAllStores.ts', () => ({ resetAllStores: mocks.resetAllStores }))

const PERSIST_KEY = 'auth-storage'

const makeAuthToken = (over: { id?: number; isSuperUser?: boolean } = {}) =>
  ({ isSuperUser: over.isSuperUser ?? false, profile: { id: over.id ?? 7 }, permissions: [] }) as unknown as AuthToken

const makeResponse = (over: { authToken?: AuthToken | null; accessToken?: string } = {}) =>
  ({
    authToken: 'authToken' in over ? over.authToken : makeAuthToken(),
    accessToken: 'accessToken' in over ? over.accessToken : 'access-1',
  }) as unknown as ProfilePasswordTokenResponse

const axiosErrorWithStatus = (status: number) =>
  new AxiosError('failed', undefined, undefined, undefined, { status } as AxiosResponse)

const state = () => useAuthStore.getState()
const setCookie = (name: string, value: string) => {
  document.cookie = `${name}=${value}; path=/`
}
const clearAllCookies = () => {
  for (const cookie of document.cookie.split('; ')) {
    const name = cookie.split('=')[0]
    if (name) document.cookie = `${name}=; expires=${new Date(0).toUTCString()}; path=/`
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  clearAllCookies()
  useAuthStore.setState(useAuthStore.getInitialState(), true)
  localStorage.clear() // the reset above is itself persisted, so clear afterwards

  mocks.logoutApi.mockResolvedValue(undefined)
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('access token helpers', () => {
  it('getAccessToken returns an empty string when nothing is stored', () => {
    expect(getAccessToken()).toBe('')
  })

  it('setAccessToken stores the token under ACCESS_TOKEN_KEY', () => {
    setAccessToken('abc')

    expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBe('abc')
    expect(getAccessToken()).toBe('abc')
  })

  it('removeAccessToken deletes it', () => {
    setAccessToken('abc')
    removeAccessToken()

    expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull()
    expect(getAccessToken()).toBe('')
  })
})

describe('getCookie', () => {
  it('returns null when there are no cookies', () => {
    expect(getCookie('csrf_token')).toBeNull()
  })

  it('returns the value of a cookie', () => {
    setCookie('csrf_token', 'abc')

    expect(getCookie('csrf_token')).toBe('abc')
  })

  it('finds the right cookie among several', () => {
    setCookie('first', '1')
    setCookie('csrf_token', 'abc')
    setCookie('last', '3')

    expect(getCookie('csrf_token')).toBe('abc')
    expect(getCookie('first')).toBe('1')
    expect(getCookie('last')).toBe('3')
  })

  it('returns null for a cookie that is not set', () => {
    setCookie('other', '1')

    expect(getCookie('csrf_token')).toBeNull()
  })

  it('returns null for a cookie with an empty value', () => {
    setCookie('csrf_token', '')

    expect(getCookie('csrf_token')).toBeNull()
  })

  it('does not match a cookie whose name merely ends with the requested name', () => {
    setCookie('x_csrf_token', 'wrong')

    expect(getCookie('csrf_token')).toBeNull()
  })
})

describe('useAuthStore', () => {
  it('starts logged out and not loading', () => {
    expect(state()).toMatchObject({ authToken: null, isAuthenticated: false, isSuperUser: false, isLoading: false })
  })

  it('setLoading sets the flag', () => {
    state().setLoading(true)
    expect(state().isLoading).toBe(true)

    state().setLoading(false)
    expect(state().isLoading).toBe(false)
  })

  describe('login', () => {
    it('stores the access token and marks the user authenticated', () => {
      const authToken = makeAuthToken({ id: 7 })

      state().login(makeResponse({ authToken, accessToken: 'tok' }))

      expect(getAccessToken()).toBe('tok')
      expect(state()).toMatchObject({ authToken, isAuthenticated: true, isSuperUser: false })
    })

    it('copies isSuperUser from the auth token', () => {
      state().login(makeResponse({ authToken: makeAuthToken({ isSuperUser: true }) }))

      expect(state().isSuperUser).toBe(true)
    })

    it('is not authenticated when no access token is available', () => {
      state().login(makeResponse({ accessToken: '' }))

      expect(state().isAuthenticated).toBe(false)
      expect(state().authToken).not.toBeNull()
    })

    it('stays authenticated on a response without a new token, if one is already stored', () => {
      setAccessToken('existing')

      state().login(makeResponse({ accessToken: '' }))

      expect(getAccessToken()).toBe('existing')
      expect(state().isAuthenticated).toBe(true)
    })

    it('handles a response without an auth token', () => {
      state().login(makeResponse({ authToken: null, accessToken: 'tok' }))

      expect(state()).toMatchObject({ authToken: null, isSuperUser: false, isAuthenticated: true })
    })
  })

  describe('logout', () => {
    const signIn = (id = 7) => {
      state().login(makeResponse({ authToken: makeAuthToken({ id }), accessToken: 'tok' }))
      setCookie('refresh_token', 'r')
      setCookie('csrf_token', 'c')
    }

    it('calls the logout API with the profile id', async () => {
      signIn(7)

      await state().logout()

      expect(mocks.logoutApi).toHaveBeenCalledTimes(1)
      expect(mocks.logoutApi).toHaveBeenCalledWith(7)
    })

    it('clears the session: state, access token, cookies, and the other stores', async () => {
      signIn()

      await state().logout()

      expect(state()).toMatchObject({ authToken: null, isAuthenticated: false, isSuperUser: false })
      expect(getAccessToken()).toBe('')
      expect(getCookie('refresh_token')).toBeNull()
      expect(getCookie('csrf_token')).toBeNull()
      expect(mocks.resetAllStores).toHaveBeenCalledTimes(1)
    })

    it('does not touch unrelated cookies', async () => {
      signIn()
      setCookie('keep_me', 'yes')

      await state().logout()

      expect(getCookie('keep_me')).toBe('yes')
    })

    it('still clears the session when the logout API fails', async () => {
      signIn()
      mocks.logoutApi.mockRejectedValue(new Error('server down'))

      await expect(state().logout()).resolves.toBeUndefined()

      expect(state().isAuthenticated).toBe(false)
      expect(getAccessToken()).toBe('')
      expect(mocks.resetAllStores).toHaveBeenCalledTimes(1)
      expect(console.error).toHaveBeenCalled()
    })

    it('skips the API call when nobody is signed in, but still cleans up', async () => {
      setAccessToken('orphan')

      await state().logout()

      expect(mocks.logoutApi).not.toHaveBeenCalled()
      expect(getAccessToken()).toBe('')
      expect(mocks.resetAllStores).toHaveBeenCalledTimes(1)
    })

    it('skips the API call when the profile id is not a positive number', async () => {
      useAuthStore.setState({ authToken: makeAuthToken({ id: 0 }) })

      await state().logout()

      expect(mocks.logoutApi).not.toHaveBeenCalled()
      expect(state().authToken).toBeNull()
    })
  })

  describe('refreshTokens', () => {
    beforeEach(() => {
      useAuthStore.setState({ authToken: makeAuthToken({ id: 7 }) })
      setCookie('csrf_token', 'csrf-abc')
    })

    it('sends the profile id and CSRF cookie, stores the new tokens and returns true', async () => {
      mocks.refreshTokenApi.mockResolvedValue(makeResponse({ accessToken: 'new-token' }))

      const ok = await state().refreshTokens()

      expect(ok).toBe(true)
      expect(mocks.refreshTokenApi).toHaveBeenCalledWith(7, 'csrf-abc')
      expect(getAccessToken()).toBe('new-token')
      expect(state().isAuthenticated).toBe(true)
    })

    it('sends 0 and an empty CSRF token when there is no profile or cookie', async () => {
      useAuthStore.setState({ authToken: null })
      clearAllCookies()
      mocks.refreshTokenApi.mockResolvedValue(makeResponse())

      await state().refreshTokens()

      expect(mocks.refreshTokenApi).toHaveBeenCalledWith(0, '')
    })

    it('is loading while the request is in flight and not loading afterwards', async () => {
      let loadingDuringRequest: boolean | undefined
      mocks.refreshTokenApi.mockImplementation(async () => {
        loadingDuringRequest = state().isLoading
        return makeResponse()
      })

      await state().refreshTokens()

      expect(loadingDuringRequest).toBe(true)
      expect(state().isLoading).toBe(false)
    })

    describe('when the refresh request fails', () => {
      let logout: Mock<() => Promise<void>>

      beforeEach(() => {
        logout = vi.fn(async () => undefined)
        useAuthStore.setState({ logout })
      })

      it.each([400, 401, 403, 419, 499])('logs out on a %i (the refresh token is no longer valid)', async (status) => {
        mocks.refreshTokenApi.mockRejectedValue(axiosErrorWithStatus(status))

        const ok = await state().refreshTokens()

        expect(ok).toBe(false)
        expect(logout).toHaveBeenCalledTimes(1)
        expect(state().isLoading).toBe(false)
      })

      it.each([500, 502, 503])('keeps the session on a %i (a server problem, not a bad token)', async (status) => {
        mocks.refreshTokenApi.mockRejectedValue(axiosErrorWithStatus(status))

        const ok = await state().refreshTokens()

        expect(ok).toBe(false)
        expect(logout).not.toHaveBeenCalled()
        expect(state().isLoading).toBe(false)
      })

      it('keeps the session on a network error (no response)', async () => {
        mocks.refreshTokenApi.mockRejectedValue(new AxiosError('Network Error'))

        expect(await state().refreshTokens()).toBe(false)
        expect(logout).not.toHaveBeenCalled()
      })

      it('keeps the session on a non-axios error', async () => {
        mocks.refreshTokenApi.mockRejectedValue(new TypeError('bad'))

        expect(await state().refreshTokens()).toBe(false)
        expect(logout).not.toHaveBeenCalled()
        expect(state().isLoading).toBe(false)
      })
    })

    it('ends the session for real when the server rejects the refresh token', async () => {
      state().login(makeResponse({ accessToken: 'old' }))
      mocks.refreshTokenApi.mockRejectedValue(axiosErrorWithStatus(401))

      const ok = await state().refreshTokens()

      expect(ok).toBe(false)
      expect(state()).toMatchObject({ authToken: null, isAuthenticated: false })
      expect(getAccessToken()).toBe('')
      expect(mocks.resetAllStores).toHaveBeenCalledTimes(1)
    })
  })

  describe('persistence', () => {
    const persisted = () => JSON.parse(localStorage.getItem(PERSIST_KEY) ?? 'null')

    it('saves only authToken, isAuthenticated and isSuperUser', () => {
      state().login(makeResponse({ authToken: makeAuthToken({ id: 7, isSuperUser: true }) }))
      state().setLoading(true)

      expect(Object.keys(persisted().state).sort()).toEqual(['authToken', 'isAuthenticated', 'isSuperUser'])
      expect(persisted().state).toMatchObject({ isAuthenticated: true, isSuperUser: true })
    })

    it('never saves the access token itself in the persisted store', () => {
      state().login(makeResponse({ accessToken: 'secret-token' }))

      expect(localStorage.getItem(PERSIST_KEY)).not.toContain('secret-token')
    })

    it('restores the saved session on rehydrate', async () => {
      const authToken = makeAuthToken({ id: 9, isSuperUser: true })
      localStorage.setItem(
        PERSIST_KEY,
        JSON.stringify({ state: { authToken, isAuthenticated: true, isSuperUser: true }, version: 0 }),
      )

      await useAuthStore.persist.rehydrate()

      expect(state()).toMatchObject({ authToken, isAuthenticated: true, isSuperUser: true, isLoading: false })
    })

    it('keeps the actions working after rehydrating', async () => {
      localStorage.setItem(
        PERSIST_KEY,
        JSON.stringify({ state: { authToken: null, isAuthenticated: false, isSuperUser: false }, version: 0 }),
      )

      await useAuthStore.persist.rehydrate()
      state().setLoading(true)

      expect(state().isLoading).toBe(true)
    })

    it('is cleared of the session after logout', async () => {
      state().login(makeResponse())

      await state().logout()

      expect(persisted().state).toMatchObject({ authToken: null, isAuthenticated: false, isSuperUser: false })
    })
  })
})
