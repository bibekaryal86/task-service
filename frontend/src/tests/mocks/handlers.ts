import { HttpResponse, http } from 'msw'

import { api, authApi } from './urls'

import { APP_ID } from '@/constants'

export const handlers = [
  http.get(api('/users'), () => HttpResponse.json([{ id: 1, name: 'Ada Lovelace' }])),
  http.get(api('/users/:id'), ({ params }) => HttpResponse.json({ id: Number(params.id), name: 'Ada Lovelace' })),
  http.post(api('/users'), async ({ request }) => {
    const body = (await request.json()) as Record<string, unknown>
    return HttpResponse.json({ id: 2, ...body }, { status: 201 })
  }),
  http.put(api('/users/:id'), async ({ params, request }) => {
    const body = (await request.json()) as Record<string, unknown>
    return HttpResponse.json({ id: Number(params.id), ...body })
  }),
  http.patch(api('/users/:id'), async ({ params, request }) => {
    const body = (await request.json()) as Record<string, unknown>
    return HttpResponse.json({ id: Number(params.id), ...body })
  }),
  http.delete(api('/users/:id'), () => HttpResponse.json({ success: true })),

  http.get(api('/echo-headers'), ({ request }) =>
    HttpResponse.json({ authorization: request.headers.get('authorization') }),
  ),
  http.get(api('/echo-params'), ({ request }) => {
    const url = new URL(request.url)
    return HttpResponse.json(Object.fromEntries(url.searchParams.entries()))
  }),
  http.get(api(`/platform/${APP_ID}/info`), () => HttpResponse.json({ platformId: APP_ID })),

  http.get(authApi('/me'), () => HttpResponse.json({ id: 1, name: 'Ada Lovelace' })),
  http.get(authApi('/echo-headers'), ({ request }) =>
    HttpResponse.json({ authorization: request.headers.get('authorization') }),
  ),
]
