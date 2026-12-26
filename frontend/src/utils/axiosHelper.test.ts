import axios, { AxiosError, type AxiosResponse } from 'axios'
import { http, HttpResponse } from 'msw/http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { apiHelperAuth, apiHelperCore, extractAxiosErrorMessage } from './axiosHelper'

import { APP_ID, BASE_URL, BASE_URL_AUTH } from '@/constants'
import { server } from '@/tests'

// Only the stores are mocked. Axios, its interceptors and the retry logic are real; MSW answers at the network level.
const mocks = vi.hoisted(() => ({
  getAccessToken: vi.fn<() => string | null>(),
  showSpinner: vi.fn(),
  hideSpinner: vi.fn(),
  showAlert: vi.fn(),
  refreshTokens: vi.fn<() => Promise<boolean>>(),
}))

vi.mock('@/stores', () => ({
  getAccessToken: mocks.getAccessToken,
  useSpinnerStore: { getState: () => ({ showSpinner: mocks.showSpinner, hideSpinner: mocks.hideSpinner }) },
  useAlertStore: { getState: () => ({ showAlert: mocks.showAlert }) },
  useAuthStore: { getState: () => ({ refreshTokens: mocks.refreshTokens }) },
}))

// Requests resolve against the jsdom page origin, so build handler URLs from it (see environmentOptions in vite.config).
const core = (path: string) => `${window.location.origin}${BASE_URL}${path}`
const auth = (path: string) => `${window.location.origin}${BASE_URL_AUTH}${path}`
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const unauthorized = () => new HttpResponse(null, { status: 401 })

beforeEach(() => {
  vi.resetAllMocks()
  mocks.getAccessToken.mockReturnValue(null)
  mocks.refreshTokens.mockResolvedValue(false)
  vi.spyOn(console, 'log').mockImplementation(() => {}) // the interceptor logs every failed request
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('extractAxiosErrorMessage', () => {
  const axiosError = (status?: number, data?: unknown) => {
    const response =
      status === undefined ? undefined : ({ status, data, statusText: '', headers: {}, config: {} } as AxiosResponse)
    return new AxiosError('failed', undefined, undefined, undefined, response)
  }

  it.each([[null], [undefined], ['a string'], [new Error('boom')], [{ response: { status: 500 } }]])(
    'returns the generic message for a non-axios value: %j',
    (error) => {
      expect(extractAxiosErrorMessage(error)).toBe('An unexpected error occurred')
    },
  )

  describe('with a response', () => {
    it('prefers the backend errMsg over the status text', () => {
      const data = { responseMetadata: { responseStatusInfo: { errMsg: 'Task is locked' } } }
      expect(extractAxiosErrorMessage(axiosError(404, data))).toBe('Task is locked')
    })

    describe('from our own server', () => {
      const requestId = '994ffa55-4628-48c7-ab2b-acc11fa125a1'
      const body = (errMsg: string) => ({ data: [], metadata: { responseStatusInfo: { errMsg } } })

      it.each([400, 404, 409])('shows the message without the request id (%i)', (status) => {
        const error = axiosError(status, body(`${requestId} Duplicate value: email`))
        expect(extractAxiosErrorMessage(error)).toBe('Duplicate value: email')
      })

      it('shows a message that has no request id as it is', () => {
        expect(extractAxiosErrorMessage(axiosError(409, body('Still in use')))).toBe('Still in use')
      })

      it.each([
        [401, 'Unauthorized - Please login again'],
        [403, 'Forbidden - You do not have permission'],
        [500, 'Server error - Please try again later'],
        [503, 'Service unavailable - Please try again later'],
      ])('keeps the friendlier text for %i', (status, expected) => {
        expect(extractAxiosErrorMessage(axiosError(status, body(`${requestId} Internal`)))).toBe(expected)
      })

      it('falls back to the status text when there is only a request id', () => {
        expect(extractAxiosErrorMessage(axiosError(404, body(`${requestId} `)))).toBe('Resource not found')
      })
    })

    it.each([
      ['no body', undefined],
      ['a null body', null],
      ['a body without metadata', { other: 1 }],
      ['partial metadata', { responseMetadata: {} }],
      ['an empty errMsg', { responseMetadata: { responseStatusInfo: { errMsg: '' } } }],
    ])('falls back to the status message for %s', (_label, data) => {
      expect(extractAxiosErrorMessage(axiosError(404, data))).toBe('Resource not found')
    })

    it.each([
      [401, 'Unauthorized - Please login again'],
      [403, 'Forbidden - You do not have permission'],
      [404, 'Resource not found'],
      [500, 'Server error - Please try again later'],
      [502, 'Bad gateway - Service temporarily unavailable'],
      [503, 'Service unavailable - Please try again later'],
      [504, 'Gateway timeout - Service took too long to respond'],
    ])('maps %i to its specific message', (status, message) => {
      expect(extractAxiosErrorMessage(axiosError(status))).toBe(message)
    })

    it.each([400, 405, 409, 422, 429, 499])('maps other 4xx (%i) to a client error', (status) => {
      expect(extractAxiosErrorMessage(axiosError(status))).toBe('Client error - Please check your request')
    })

    it.each([501, 505, 599])('maps other 5xx (%i) to a server error', (status) => {
      expect(extractAxiosErrorMessage(axiosError(status))).toBe('Server error - Please try again later')
    })

    it.each([200, 302])('returns the generic message for a non-error status (%i)', (status) => {
      expect(extractAxiosErrorMessage(axiosError(status))).toBe('An unexpected error occurred')
    })
  })

  describe('without a response', () => {
    it('reports a network error when a request was sent', () => {
      const error = new AxiosError('Network Error', 'ERR_NETWORK', undefined, {})
      expect(extractAxiosErrorMessage(error)).toBe('Network error - Please check your connection')
    })

    it('returns the generic message when the request never went out', () => {
      expect(extractAxiosErrorMessage(axiosError())).toBe('An unexpected error occurred')
    })
  })
})

describe('ApiHelper requests', () => {
  describe('methods', () => {
    it('GET returns the response body and sends params as a query string', async () => {
      let url = ''
      server.use(
        http.get(core('/tasks'), ({ request }) => {
          url = request.url
          return HttpResponse.json({ items: [1, 2] })
        }),
      )

      const result = await apiHelperCore.get('/tasks', { page: 2, title: 'a b' })

      expect(result).toEqual({ items: [1, 2] })
      const params = new URL(url).searchParams
      expect(params.get('page')).toBe('2')
      expect(params.get('title')).toBe('a b')
    })

    it('GET repeats the name of a list parameter, which is how the server reads lists', async () => {
      let url = ''
      server.use(
        http.get(core('/tasks'), ({ request }) => {
          url = request.url
          return HttpResponse.json({})
        }),
      )

      await apiHelperCore.get('/tasks', { taskArea: ['Kitchen', 'Garden'] })

      expect(new URL(url).search).toBe('?taskArea=Kitchen&taskArea=Garden')
    })

    it.each([
      ['post', http.post, 'POST'],
      ['put', http.put, 'PUT'],
      ['patch', http.patch, 'PATCH'],
    ] as const)('%s sends the method and a JSON body, and returns the response body', async (method, handler, verb) => {
      let seen: { method: string; body: unknown } | undefined
      server.use(
        handler(core('/tasks/1'), async ({ request }) => {
          seen = { method: request.method, body: await request.json() }
          return HttpResponse.json({ saved: true })
        }),
      )

      const result = await apiHelperCore[method]('/tasks/1', { title: 'Bins' })

      expect(result).toEqual({ saved: true })
      expect(seen).toEqual({ method: verb, body: { title: 'Bins' } })
    })

    it('DELETE sends the method and returns the response body', async () => {
      let method = ''
      server.use(
        http.delete(core('/tasks/1'), ({ request }) => {
          method = request.method
          return HttpResponse.json({ deleted: true })
        }),
      )

      expect(await apiHelperCore.delete('/tasks/1')).toEqual({ deleted: true })
      expect(method).toBe('DELETE')
    })
  })

  describe('instances', () => {
    it('apiHelperCore targets the core base URL and apiHelperAuth the auth base URL', async () => {
      server.use(
        http.get(core('/ping'), () => HttpResponse.json({ from: 'core' })),
        http.get(auth('/ping'), () => HttpResponse.json({ from: 'auth' })),
      )

      expect(await apiHelperCore.get('/ping')).toEqual({ from: 'core' })
      expect(await apiHelperAuth.get('/ping')).toEqual({ from: 'auth' })
    })

    it('setBaseURL changes where later requests go', async () => {
      server.use(http.get(`${window.location.origin}/other/ping`, () => HttpResponse.json({ from: 'other' })))

      apiHelperCore.setBaseURL('/other')
      try {
        expect(await apiHelperCore.get('/ping')).toEqual({ from: 'other' })
      } finally {
        apiHelperCore.setBaseURL(BASE_URL) // the instance is shared module state, so always restore it
      }
    })
  })

  describe('url templating', () => {
    it('replaces {platformId} with the app id', async () => {
      let path = ''
      server.use(
        http.get(core('/platforms/:id/tasks'), ({ request }) => {
          path = new URL(request.url).pathname
          return HttpResponse.json({})
        }),
      )

      await apiHelperCore.get('/platforms/{platformId}/tasks')

      expect(path).toBe(`${BASE_URL}/platforms/${APP_ID}/tasks`)
    })
  })

  describe('authorization header', () => {
    const captureAuth = () => {
      const seen: { authorization: string | null } = { authorization: 'unset' }
      server.use(
        http.get(core('/me'), ({ request }) => {
          seen.authorization = request.headers.get('authorization')
          return HttpResponse.json({})
        }),
      )
      return seen
    }

    it('adds a Bearer token when one is available', async () => {
      mocks.getAccessToken.mockReturnValue('abc123')
      const seen = captureAuth()

      await apiHelperCore.get('/me')

      expect(seen.authorization).toBe('Bearer abc123')
    })

    it('sends no Authorization header when there is no token', async () => {
      const seen = captureAuth()

      await apiHelperCore.get('/me')

      expect(seen.authorization).toBeNull()
    })

    it('sends no Authorization header for noAuth requests, even with a token', async () => {
      mocks.getAccessToken.mockReturnValue('abc123')
      const seen = captureAuth()

      await apiHelperCore.get('/me', undefined, { noAuth: true })

      expect(seen.authorization).toBeNull()
    })
  })

  describe('spinner', () => {
    beforeEach(() => {
      server.use(
        http.get(core('/ok'), () => HttpResponse.json({})),
        http.get(core('/fail'), () => new HttpResponse(null, { status: 500 })),
      )
    })

    it('is shown by default and hidden once the request succeeds', async () => {
      await apiHelperCore.get('/ok')

      expect(mocks.showSpinner).toHaveBeenCalled()
      expect(mocks.hideSpinner).toHaveBeenCalled()
    })

    it('is hidden when the request fails', async () => {
      await expect(apiHelperCore.get('/fail', undefined, { showError: false })).rejects.toThrow()

      expect(mocks.hideSpinner).toHaveBeenCalled()
    })

    it('is never shown when showSpinner is false', async () => {
      await apiHelperCore.get('/ok', undefined, { showSpinner: false })

      expect(mocks.showSpinner).not.toHaveBeenCalled()
    })
  })

  describe('error handling', () => {
    it('shows an alert with the mapped message and rethrows the original error', async () => {
      server.use(http.get(core('/boom'), () => new HttpResponse(null, { status: 500 })))

      await expect(apiHelperCore.get('/boom')).rejects.toMatchObject({ response: { status: 500 } })

      expect(mocks.showAlert).toHaveBeenCalledTimes(1)
      expect(mocks.showAlert).toHaveBeenCalledWith('error', 'Server error - Please try again later')
    })

    it('shows the backend errMsg when the response carries one', async () => {
      server.use(
        http.get(core('/missing'), () =>
          HttpResponse.json(
            { responseMetadata: { responseStatusInfo: { errMsg: 'Task not found' } } },
            { status: 404 },
          ),
        ),
      )

      await expect(apiHelperCore.get('/missing')).rejects.toThrow()

      expect(mocks.showAlert).toHaveBeenCalledWith('error', 'Task not found')
    })

    it('shows a network error message when the request fails without a response', async () => {
      server.use(http.get(core('/offline'), () => HttpResponse.error()))

      await expect(apiHelperCore.get('/offline')).rejects.toThrow()

      expect(mocks.showAlert).toHaveBeenCalledWith('error', 'Network error - Please check your connection')
    })

    it('does not show an alert when showError is false, but still rejects', async () => {
      server.use(http.get(core('/boom'), () => new HttpResponse(null, { status: 500 })))

      await expect(apiHelperCore.get('/boom', undefined, { showError: false })).rejects.toThrow()

      expect(mocks.showAlert).not.toHaveBeenCalled()
    })
  })
})

describe('token refresh on 401', () => {
  let token: string | null

  beforeEach(() => {
    token = 'stale'
    mocks.getAccessToken.mockImplementation(() => token)
  })

  // Answers 200 only when the request carries the refreshed token, 401 otherwise. Records every attempt.
  const protectedRoute = (path: string) => {
    const attempts: (string | null)[] = []
    server.use(
      http.get(core(path), ({ request }) => {
        const authorization = request.headers.get('authorization')
        attempts.push(authorization)
        return authorization === 'Bearer fresh' ? HttpResponse.json({ secret: true }) : unauthorized()
      }),
    )
    return attempts
  }

  const refreshSucceeds = () =>
    mocks.refreshTokens.mockImplementation(async () => {
      token = 'fresh'
      return true
    })

  it('refreshes once and retries the request with the new token', async () => {
    refreshSucceeds()
    const attempts = protectedRoute('/secure')

    const result = await apiHelperCore.get('/secure')

    expect(result).toEqual({ secret: true })
    expect(mocks.refreshTokens).toHaveBeenCalledTimes(1)
    expect(attempts).toEqual(['Bearer stale', 'Bearer fresh'])
    expect(mocks.showAlert).not.toHaveBeenCalled()
  })

  it('rejects with the 401 and alerts when the refresh fails', async () => {
    mocks.refreshTokens.mockResolvedValue(false)
    const attempts = protectedRoute('/secure')

    await expect(apiHelperCore.get('/secure')).rejects.toMatchObject({ response: { status: 401 } })

    expect(mocks.refreshTokens).toHaveBeenCalledTimes(1)
    expect(attempts).toHaveLength(1)
    expect(mocks.showAlert).toHaveBeenCalledWith('error', 'Unauthorized - Please login again')
  })

  it('rejects with the refresh error when refreshing throws', async () => {
    mocks.refreshTokens.mockRejectedValue(new Error('refresh exploded'))
    protectedRoute('/secure')

    await expect(apiHelperCore.get('/secure', undefined, { showError: false })).rejects.toThrow('refresh exploded')
  })

  it('gives up after two refresh attempts when the server keeps answering 401', async () => {
    mocks.refreshTokens.mockResolvedValue(true) // "succeeds" but the token never becomes valid
    let hits = 0
    server.use(
      http.get(core('/always-401'), () => {
        hits += 1
        return unauthorized()
      }),
    )

    await expect(apiHelperCore.get('/always-401')).rejects.toMatchObject({ response: { status: 401 } })

    expect(hits).toBe(3) // the original request plus two retries
    expect(mocks.refreshTokens).toHaveBeenCalledTimes(2)
  })

  it('shares one refresh between concurrent requests that all hit a 401', async () => {
    mocks.refreshTokens.mockImplementation(async () => {
      await sleep(100) // long enough for every 401 below to arrive while the refresh is still in flight
      token = 'fresh'
      return true
    })
    protectedRoute('/secure')

    const results = await Promise.all([
      apiHelperCore.get('/secure'),
      apiHelperCore.get('/secure'),
      apiHelperCore.get('/secure'),
    ])

    expect(results).toEqual([{ secret: true }, { secret: true }, { secret: true }])
    expect(mocks.refreshTokens).toHaveBeenCalledTimes(1)
  })

  it('can refresh again later, because the shared refresh is cleared once it settles', async () => {
    refreshSucceeds()
    protectedRoute('/secure')

    await apiHelperCore.get('/secure')
    token = 'stale' // the new token expires too
    await apiHelperCore.get('/secure')

    expect(mocks.refreshTokens).toHaveBeenCalledTimes(2)
  })

  it('can refresh again after a failed refresh', async () => {
    mocks.refreshTokens.mockRejectedValueOnce(new Error('network down'))
    refreshSucceeds()
    protectedRoute('/secure')

    await expect(apiHelperCore.get('/secure', undefined, { showError: false })).rejects.toThrow('network down')
    await expect(apiHelperCore.get('/secure')).resolves.toEqual({ secret: true })
  })

  it.each(['/session/logout', '/session/refresh'])('never tries to refresh for %s', async (path) => {
    server.use(http.get(core(path), unauthorized))

    await expect(apiHelperCore.get(path, undefined, { showError: false })).rejects.toMatchObject({
      response: { status: 401 },
    })

    expect(mocks.refreshTokens).not.toHaveBeenCalled()
  })

  it.each([403, 404, 500])('does not refresh for a %i response', async (status) => {
    server.use(http.get(core('/other'), () => new HttpResponse(null, { status })))

    await expect(apiHelperCore.get('/other', undefined, { showError: false })).rejects.toThrow()

    expect(mocks.refreshTokens).not.toHaveBeenCalled()
  })

  it('also refreshes for requests made through the auth instance', async () => {
    refreshSucceeds()
    server.use(
      http.get(auth('/profile'), ({ request }) =>
        request.headers.get('authorization') === 'Bearer fresh' ? HttpResponse.json({ ok: true }) : unauthorized(),
      ),
    )

    await expect(apiHelperAuth.get('/profile')).resolves.toEqual({ ok: true })
    expect(mocks.refreshTokens).toHaveBeenCalledTimes(1)
  })

  describe('noAuth requests', () => {
    // There is no access token to refresh for these (e.g. login with a wrong password), so a 401 is just an error.
    it('do not trigger a refresh or a retry on 401', async () => {
      mocks.refreshTokens.mockResolvedValue(true)
      let hits = 0
      server.use(
        http.post(auth('/login'), () => {
          hits += 1
          return unauthorized()
        }),
      )

      await expect(apiHelperAuth.post('/login', { user: 'a' }, { noAuth: true })).rejects.toMatchObject({
        response: { status: 401 },
      })

      expect(mocks.refreshTokens).not.toHaveBeenCalled()
      expect(hits).toBe(1)
    })

    it('still show the error alert on 401', async () => {
      server.use(http.post(auth('/login'), unauthorized))

      await expect(apiHelperAuth.post('/login', {}, { noAuth: true })).rejects.toThrow()

      expect(mocks.showAlert).toHaveBeenCalledWith('error', 'Unauthorized - Please login again')
    })

    it('do not stop other requests from refreshing', async () => {
      refreshSucceeds()
      protectedRoute('/secure')

      await expect(apiHelperCore.get('/secure')).resolves.toEqual({ secret: true })

      expect(mocks.refreshTokens).toHaveBeenCalledTimes(1)
    })
  })
})

describe('axios is the real implementation', () => {
  it('uses axios.isAxiosError semantics for errors raised by the helper', async () => {
    server.use(http.get(core('/boom'), () => new HttpResponse(null, { status: 500 })))

    const error = await apiHelperCore.get('/boom', undefined, { showError: false }).catch((e: unknown) => e)

    expect(axios.isAxiosError(error)).toBe(true)
  })
})
