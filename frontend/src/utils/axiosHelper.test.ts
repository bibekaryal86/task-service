import { AxiosError } from 'axios'
import { HttpResponse, http } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { apiHelperAuth, apiHelperCore, extractAxiosErrorMessage } from './axiosHelper'

import { APP_ID, BASE_URL } from '@/constants'
import { server } from '@/test'
import { api, authApi } from '@/test'

// Hoisted mocks so vi.mock can use them
const mocks = vi.hoisted(() => ({
  getAccessToken: vi.fn((): string | null => 'test-token'),
  refreshTokens: vi.fn(async (): Promise<boolean> => true),
  showSpinner: vi.fn(),
  hideSpinner: vi.fn(),
  showAlert: vi.fn(),
}))

vi.mock('@/stores', () => ({
  getAccessToken: mocks.getAccessToken,
  useAuthStore: {
    getState: () => ({ refreshTokens: mocks.refreshTokens }),
  },
  useSpinnerStore: {
    getState: () => ({
      showSpinner: mocks.showSpinner,
      hideSpinner: mocks.hideSpinner,
    }),
  },
  useAlertStore: {
    getState: () => ({ showAlert: mocks.showAlert }),
  },
}))

function makeAxiosError({
  status,
  data,
  request,
}: {
  status?: number
  data?: unknown
  request?: unknown
} = {}) {
  const error = new AxiosError('Request failed')
  if (status !== undefined) {
    error.response = {
      status,
      data,
      headers: {},
      config: {},
      statusText: '',
    } as never
  }
  if (request !== undefined) {
    error.request = request
  }
  return error
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'log').mockImplementation(() => {})
  mocks.getAccessToken.mockReturnValue('test-token')
  mocks.refreshTokens.mockResolvedValue(true)
})

describe('extractAxiosErrorMessage', () => {
  it('prefers the backend errMsg when present', () => {
    const error = makeAxiosError({
      status: 400,
      data: {
        responseMetadata: {
          responseStatusInfo: { errMsg: 'Custom backend error' },
        },
      },
    })
    expect(extractAxiosErrorMessage(error)).toBe('Custom backend error')
  })

  it.each([
    [401, 'Unauthorized - Please login again'],
    [403, 'Forbidden - You do not have permission'],
    [404, 'Resource not found'],
    [500, 'Server error - Please try again later'],
    [502, 'Bad gateway - Service temporarily unavailable'],
    [503, 'Service unavailable - Please try again later'],
    [504, 'Gateway timeout - Service took too long to respond'],
    [400, 'Client error - Please check your request'],
    [422, 'Client error - Please check your request'],
    [501, 'Server error - Please try again later'],
    [599, 'Server error - Please try again later'],
  ])('maps status %i to %s', (status, expected) => {
    expect(extractAxiosErrorMessage(makeAxiosError({ status }))).toBe(expected)
  })

  it('returns network error when there is a request but no response', () => {
    expect(extractAxiosErrorMessage(makeAxiosError({ request: {} }))).toBe(
      'Network error - Please check your connection',
    )
  })

  it.each([
    ['axios error with neither response nor request', makeAxiosError()],
    ['plain Error', new Error('boom')],
    ['null', null],
    ['undefined', undefined],
    ['string', 'boom'],
    ['plain object', {}],
  ])('returns unexpected error for %s', (_label, input) => {
    expect(extractAxiosErrorMessage(input)).toBe('An unexpected error occurred')
  })
})

describe('ApiHelper CRUD', () => {
  it('get returns data and forwards params', async () => {
    const users = await apiHelperCore.get<Array<{ id: number; name: string }>>('/users')
    expect(users).toEqual([{ id: 1, name: 'Ada Lovelace' }])

    const params = await apiHelperCore.get<Record<string, string>>('/echo-params', {
      q: 'ada',
      page: '2',
    })
    expect(params).toEqual({ q: 'ada', page: '2' })
  })

  it('post / put / patch / delete send the right method and body', async () => {
    await expect(apiHelperCore.post('/users', { name: 'Grace' })).resolves.toEqual({
      id: 2,
      name: 'Grace',
    })
    await expect(apiHelperCore.put('/users/1', { name: 'Grace Hopper' })).resolves.toEqual({
      id: 1,
      name: 'Grace Hopper',
    })
    await expect(apiHelperCore.patch('/users/1', { name: 'G. Hopper' })).resolves.toEqual({
      id: 1,
      name: 'G. Hopper',
    })
    await expect(apiHelperCore.delete('/users/1')).resolves.toEqual({ success: true })
  })

  it('auth helper uses the auth base URL', async () => {
    await expect(apiHelperAuth.get('/me')).resolves.toEqual({
      id: 1,
      name: 'Ada Lovelace',
    })
  })

  it('replaces {platformId} in the URL', async () => {
    await expect(apiHelperCore.get('/platform/{platformId}/info')).resolves.toEqual({
      platformId: APP_ID,
    })
  })

  it('still works with withCredentials', async () => {
    await expect(apiHelperCore.get('/users', undefined, { withCredentials: true })).resolves.toEqual([
      { id: 1, name: 'Ada Lovelace' },
    ])
  })
})

describe('ApiHelper error and spinner handling', () => {
  it('shows an alert by default and rethrows', async () => {
    server.use(http.get(api('/missing'), () => HttpResponse.json({}, { status: 404 })))

    await expect(apiHelperCore.get('/missing')).rejects.toMatchObject({
      response: { status: 404 },
    })
    expect(mocks.showAlert).toHaveBeenCalledWith('error', 'Resource not found')
  })

  it('uses the backend errMsg for the alert when present', async () => {
    server.use(
      http.get(api('/bad'), () =>
        HttpResponse.json(
          {
            responseMetadata: {
              responseStatusInfo: { errMsg: 'Custom backend error' },
            },
          },
          { status: 400 },
        ),
      ),
    )

    await expect(apiHelperCore.get('/bad')).rejects.toThrow()
    expect(mocks.showAlert).toHaveBeenCalledWith('error', 'Custom backend error')
  })

  it('skips the alert when showError is false but still rethrows', async () => {
    server.use(http.get(api('/missing'), () => HttpResponse.json({}, { status: 404 })))

    await expect(apiHelperCore.get('/missing', undefined, { showError: false })).rejects.toThrow()
    expect(mocks.showAlert).not.toHaveBeenCalled()
  })

  it('shows spinner by default and hides it on success and error', async () => {
    await apiHelperCore.get('/users')
    expect(mocks.showSpinner).toHaveBeenCalled()
    expect(mocks.hideSpinner).toHaveBeenCalled()

    vi.clearAllMocks()
    server.use(http.get(api('/missing'), () => HttpResponse.json({}, { status: 404 })))
    await expect(apiHelperCore.get('/missing')).rejects.toThrow()
    expect(mocks.hideSpinner).toHaveBeenCalled()
  })

  it('does not show spinner when showSpinner is false', async () => {
    await apiHelperCore.get('/users', undefined, { showSpinner: false })
    expect(mocks.showSpinner).not.toHaveBeenCalled()
    expect(mocks.hideSpinner).toHaveBeenCalled()
  })
})

describe('request interceptor: auth header', () => {
  it('sends Bearer token by default', async () => {
    const res = await apiHelperCore.get<{ authorization: string | null }>('/echo-headers')
    expect(res.authorization).toBe('Bearer test-token')
  })

  it('sends Bearer token on the auth instance too', async () => {
    const res = await apiHelperAuth.get<{ authorization: string | null }>('/echo-headers')
    expect(res.authorization).toBe('Bearer test-token')
  })

  it('skips the token when noAuth is true', async () => {
    const res = await apiHelperCore.get<{ authorization: string | null }>('/echo-headers', undefined, { noAuth: true })
    expect(res.authorization).toBeNull()
  })

  it('sends no token when getAccessToken returns null', async () => {
    mocks.getAccessToken.mockReturnValue(null)
    const res = await apiHelperCore.get<{ authorization: string | null }>('/echo-headers')
    expect(res.authorization).toBeNull()
  })
})

describe('response interceptor: 401 refresh', () => {
  it('retries once with the new token after a successful refresh', async () => {
    let currentToken = 'old-token'
    mocks.getAccessToken.mockImplementation(() => currentToken)
    mocks.refreshTokens.mockImplementation(async () => {
      currentToken = 'new-token'
      return true
    })

    const seen: Array<string | null> = []
    let hits = 0
    server.use(
      http.get(api('/protected'), ({ request }) => {
        hits += 1
        seen.push(request.headers.get('authorization'))
        if (hits === 1) return HttpResponse.json({}, { status: 401 })
        return HttpResponse.json({ ok: true })
      }),
    )

    await expect(apiHelperCore.get('/protected')).resolves.toEqual({ ok: true })
    expect(hits).toBe(2)
    expect(mocks.refreshTokens).toHaveBeenCalledTimes(1)
    expect(seen).toEqual(['Bearer old-token', 'Bearer new-token'])
  })

  it('does not retry when refresh fails', async () => {
    mocks.refreshTokens.mockResolvedValue(false)
    let hits = 0
    server.use(
      http.get(api('/protected'), () => {
        hits += 1
        return HttpResponse.json({}, { status: 401 })
      }),
    )

    await expect(apiHelperCore.get('/protected')).rejects.toMatchObject({
      response: { status: 401 },
    })
    expect(hits).toBe(1)
    expect(mocks.refreshTokens).toHaveBeenCalledTimes(1)
    expect(mocks.showAlert).toHaveBeenCalledWith('error', 'Unauthorized - Please login again')
  })

  it('does not refresh for logout or refresh endpoints', async () => {
    server.use(
      http.get(api('/logout'), () => HttpResponse.json({}, { status: 401 })),
      http.get(api('/refresh'), () => HttpResponse.json({}, { status: 401 })),
    )

    await expect(apiHelperCore.get('/logout')).rejects.toMatchObject({
      response: { status: 401 },
    })
    await expect(apiHelperCore.get('/refresh')).rejects.toMatchObject({
      response: { status: 401 },
    })
    expect(mocks.refreshTokens).not.toHaveBeenCalled()
  })

  it('does not refresh for non-401 errors', async () => {
    server.use(http.get(api('/forbidden'), () => HttpResponse.json({}, { status: 403 })))
    await expect(apiHelperCore.get('/forbidden')).rejects.toMatchObject({
      response: { status: 403 },
    })
    expect(mocks.refreshTokens).not.toHaveBeenCalled()
  })

  it('gives up after 2 retries when refresh keeps succeeding but the API keeps returning 401', async () => {
    let hits = 0
    server.use(
      http.get(api('/always-401'), () => {
        hits += 1
        return HttpResponse.json({}, { status: 401 })
      }),
    )

    await expect(apiHelperCore.get('/always-401')).rejects.toMatchObject({
      response: { status: 401 },
    })
    expect(hits).toBe(3)
    expect(mocks.refreshTokens).toHaveBeenCalledTimes(2)
  })

  it('retries on the auth instance too', async () => {
    let hits = 0
    server.use(
      http.get(authApi('/protected'), () => {
        hits += 1
        if (hits === 1) return HttpResponse.json({}, { status: 401 })
        return HttpResponse.json({ ok: true })
      }),
    )

    await expect(apiHelperAuth.get('/protected')).resolves.toEqual({ ok: true })
    expect(hits).toBe(2)
    expect(mocks.refreshTokens).toHaveBeenCalledTimes(1)
  })

  it('dedupes concurrent 401s into a single refresh', async () => {
    let currentToken = 'old-token'
    mocks.getAccessToken.mockImplementation(() => currentToken)
    mocks.refreshTokens.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
      currentToken = 'new-token'
      return true
    })

    let hits = 0
    server.use(
      http.get(api('/protected'), () => {
        hits += 1
        if (hits <= 2) return HttpResponse.json({}, { status: 401 })
        return HttpResponse.json({ ok: true })
      }),
    )

    const [a, b] = await Promise.all([
      apiHelperCore.get<{ ok: boolean }>('/protected'),
      apiHelperCore.get<{ ok: boolean }>('/protected'),
    ])

    expect(a).toEqual({ ok: true })
    expect(b).toEqual({ ok: true })
    expect(mocks.refreshTokens).toHaveBeenCalledTimes(1)
    expect(hits).toBe(4)
  })
})

describe('setBaseURL', () => {
  it('changes where requests go', async () => {
    try {
      apiHelperCore.setBaseURL('http://localhost:3000/other-base')
      server.use(
        http.get('http://localhost:3000/other-base/users', () => HttpResponse.json([{ id: 99, name: 'Other Base' }])),
      )
      await expect(apiHelperCore.get('/users')).resolves.toEqual([{ id: 99, name: 'Other Base' }])
    } finally {
      apiHelperCore.setBaseURL(BASE_URL)
    }

    // Sanity check that restore worked
    await expect(apiHelperCore.get('/users')).resolves.toEqual([{ id: 1, name: 'Ada Lovelace' }])
  })
})
