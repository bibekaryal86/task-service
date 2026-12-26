import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw/http'
import { PAGE_DEFAULT_LIMIT, PAGE_MAX_LIMIT, permissions } from 'task-service-common'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { BASE_URL } from '@/constants'
import { renderApp, resetApp, server } from '@/tests'

// The members page is rendered inside the real app against a small in-memory backend, which like the real one stores
// names in capitals, lists members by name, and refuses an email that is already in use.

const { create: CAN_CREATE, update: CAN_UPDATE, delete: CAN_DELETE, audit: CAN_AUDIT } = permissions.members
const ALL_PERMISSIONS = [CAN_CREATE, CAN_UPDATE, CAN_DELETE, CAN_AUDIT]

interface Member {
  id: string
  name: string
  email: string
  timezone: string
  history?: unknown[]
}

const ada: Member = { id: '7', name: 'ADA LOVELACE', email: 'ada@example.com', timezone: 'Europe/London' }
const bob: Member = { id: '8', name: 'BOB BUILDER', email: 'bob@example.com', timezone: 'America/Denver' }

const api = (path: string) => `${window.location.origin}${BASE_URL}${path}`

const startBackend = (initial: Member[], maxPerPage = PAGE_MAX_LIMIT) => {
  let members = initial.map((m) => ({ ...m }))
  const requests: { method: string; path: string; body: unknown }[] = []
  const respond = (data: unknown[], totalPages = 1) =>
    HttpResponse.json({ data, metadata: { responsePageInfo: { totalPages } } })
  const refuse = (errMsg: string, status: number) =>
    HttpResponse.json({ data: [], metadata: { responseStatusInfo: { errMsg } } }, { status })
  const track = async (request: Request) => {
    const url = new URL(request.url)
    const text = await request.clone().text()
    const body = text ? JSON.parse(text) : undefined
    requests.push({ method: request.method, path: url.pathname.slice(BASE_URL.length) + url.search, body })
    return body as Member
  }
  const taken = (email: string, id?: string) => members.some((m) => m.email === email && m.id !== id)

  server.use(
    http.get(api('/v1/members'), async ({ request }) => {
      await track(request)
      const { searchParams } = new URL(request.url)
      const limit = Math.min(Number(searchParams.get('limit') ?? PAGE_DEFAULT_LIMIT), maxPerPage)
      const end = Number(searchParams.get('page') ?? 1) * limit
      const sorted = [...members].sort((a, b) => a.name.localeCompare(b.name))
      return respond(sorted.slice(end - limit, end), Math.ceil(sorted.length / limit))
    }),
    http.get(api('/v1/members/:id'), async ({ request, params }) => {
      await track(request)
      return respond(members.filter((m) => m.id === params.id))
    }),
    http.post(api('/v1/members'), async ({ request }) => {
      const body = await track(request)
      if (taken(body.email)) return refuse('994ffa55-4628-48c7-ab2b-acc11fa125a1 Duplicate value: email', 409)
      const created = { ...body, id: String(100 + members.length), name: body.name.toUpperCase() }
      members.push(created)
      return respond([created])
    }),
    http.patch(api('/v1/members/:id'), async ({ request, params }) => {
      const body = await track(request)
      if (taken(body.email, String(params.id)))
        return refuse('994ffa55-4628-48c7-ab2b-acc11fa125a1 Duplicate value: email', 409)
      const target = members.find((m) => m.id === params.id)!
      Object.assign(target, body, { name: body.name.toUpperCase() })
      return respond([target])
    }),
    http.delete(api('/v1/members/:id'), async ({ request, params }) => {
      await track(request)
      members = members.filter((m) => m.id !== params.id)
      return respond([])
    }),
  )

  return { sent: (method: string) => requests.filter((r) => r.method === method) }
}

const openMembers = async (members = [bob, ada], granted = ALL_PERMISSIONS, maxPerPage?: number) => {
  const backend = startBackend(members, maxPerPage)
  const rendered = renderApp('/members', { signedIn: true, permissions: granted })
  await screen.findByRole('heading', { name: 'Members' })
  if (members.length > 0) await screen.findByRole('table')
  return { backend, ...rendered }
}
type User = Awaited<ReturnType<typeof openMembers>>['user']

const row = (member: Member) => screen.getByText(member.email).closest('tr') as HTMLElement
const names = () =>
  within(screen.getByRole('table', { hidden: true })) // hidden: a dialog hides the page behind it
    .getAllByRole('row', { hidden: true })
    .slice(1)
    .map((r) => within(r).getAllByRole('cell', { hidden: true })[0].querySelector('p')!.textContent)
const dialog = (name: string) => screen.getByRole('dialog', { name })
const field = (name: string) => screen.getByRole('textbox', { name })
const click = (user: User, name: string) => user.click(screen.getByRole('button', { name }))
const act = (user: User, member: Member, name: 'Edit' | 'Delete' | 'History') =>
  user.click(within(row(member)).getByRole('button', { name }))
const refill = async (user: User, name: string, value: string) => {
  await user.clear(field(name))
  await user.type(field(name), value)
}
const fillIn = async (user: User, { name, email, timezone }: Omit<Member, 'id'>) => {
  await refill(user, 'Name', name)
  await refill(user, 'Email', email)
  await refill(user, 'Timezone', timezone)
}
const expectClosed = () => waitFor(() => expect(document.querySelector('.MuiDialog-root')).not.toBeInTheDocument())
const failWith = (method: 'post' | 'patch' | 'delete' | 'get', path: string, status = 500) =>
  server.use(http[method](api(path), () => new HttpResponse(null, { status })))
const gate = () => {
  let release!: () => void
  const opened = new Promise<void>((resolve) => (release = resolve))
  return { opened, release }
}

const SERVER_ERROR = 'Server error - Please try again later'
const UNSAVED = /You have unsaved changes/
const grace = { name: 'Grace Hopper', email: 'grace@example.com', timezone: 'America/New_York' }

beforeEach(() => {
  resetApp()
  vi.spyOn(console, 'log').mockImplementation(() => {}) // the API client logs every failed request
})

describe('the list', () => {
  it('shows each member with their details, by name, and how many there are', async () => {
    await openMembers()

    expect(names()).toEqual([ada.name, bob.name])
    expect(within(row(bob)).getByText(bob.timezone)).toBeInTheDocument()
    expect(screen.getByText('Showing 2 members')).toBeInTheDocument()
  })

  it('counts a single member as one', async () => {
    await openMembers([ada])

    expect(screen.getByText('Showing 1 member')).toBeInTheDocument()
  })

  it('shows every member when they take more than one page', async () => {
    const many = Array.from({ length: 5 }, (_, i) => ({
      ...bob,
      id: `${i + 100}`,
      name: `M${i}`,
      email: `m${i}@example.com`,
    }))
    await openMembers(many, ALL_PERMISSIONS, 2)

    expect(names()).toEqual(['M0', 'M1', 'M2', 'M3', 'M4'])
    expect(screen.getByText('Showing 5 members')).toBeInTheDocument()
  })

  it('says so when there are none', async () => {
    await openMembers([])

    expect(await screen.findByText('No members found')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.queryByText(/Showing/)).not.toBeInTheDocument()
  })

  it('does not claim there are none while they load, or when they cannot be loaded', async () => {
    startBackend([])
    const hold = gate()
    server.use(
      http.get(api('/v1/members'), async () => {
        await hold.opened
        return new HttpResponse(null, { status: 500 })
      }),
    )
    renderApp('/members', { signedIn: true, permissions: ALL_PERMISSIONS })

    expect((await screen.findAllByRole('progressbar')).length).toBeGreaterThan(0)
    expect(screen.queryByText('No members found')).not.toBeInTheDocument()

    hold.release()
    expect(await screen.findByText(/Couldn’t load members:/)).toBeVisible()
    expect(screen.queryByText('No members found')).not.toBeInTheDocument()
  })
})

describe('what each permission allows', () => {
  it.each([
    ['nothing', [], []],
    ['create', [CAN_CREATE], ['Create New Member']],
    ['update', [CAN_UPDATE], ['Edit']],
    ['delete', [CAN_DELETE], ['Delete']],
    ['audit', [CAN_AUDIT], ['History']],
  ])('offers only the matching action: %s', async (_name, granted, expected) => {
    await openMembers([ada], granted)

    const offered = ['Create New Member', 'Edit', 'Delete', 'History'].filter((name) =>
      screen.queryByRole('button', { name }),
    )
    expect(offered).toEqual(expected)
  })
})

describe('creating a member', () => {
  const openForm = async () => {
    const page = await openMembers()
    await click(page.user, 'Create New Member')
    return page
  }

  it('adds the member to the list, says so, and starts empty the next time', async () => {
    const { user, backend } = await openForm()

    await fillIn(user, grace)
    await click(user, 'Create Member')

    expect(await screen.findByText('Successfully Created Member...')).toBeVisible()
    await expectClosed()
    await waitFor(() => expect(names()).toEqual([ada.name, bob.name, 'GRACE HOPPER']))
    expect(backend.sent('POST')).toEqual([{ method: 'POST', path: '/v1/members', body: grace }])

    await click(user, 'Create New Member')
    for (const name of ['Name', 'Email', 'Timezone']) expect(field(name)).toHaveValue('')
  })

  it('asks for every missing value before anything is sent', async () => {
    const { user, backend } = await openForm()

    await click(user, 'Create Member')
    for (const name of ['Name', 'Email', 'Timezone']) {
      expect(screen.getByText(`${name} is required`)).toBeInTheDocument()
    }

    await user.type(field('Name'), 'G')
    expect(screen.queryByText('Name is required')).not.toBeInTheDocument()
    await click(user, 'Create Member')
    expect(screen.getByText('Email is required')).toBeInTheDocument()
    expect(backend.sent('POST')).toHaveLength(0)
  })

  it('keeps the form as it was filled in when the server refuses, so it can be corrected', async () => {
    const { user } = await openForm()

    await fillIn(user, { ...grace, email: ada.email })
    await click(user, 'Create Member')

    expect(await screen.findByText('Duplicate value: email')).toBeVisible()
    expect(dialog('Create Member')).toBeInTheDocument()
    expect(field('Name')).toHaveValue(grace.name)

    await refill(user, 'Email', grace.email)
    await click(user, 'Create Member')
    await expectClosed()
    expect(screen.getByText('Successfully Created Member...')).toBeVisible()
    await waitFor(() => expect(names()).toContain('GRACE HOPPER'))
  })

  it('cannot be sent twice or closed while it is being saved', async () => {
    const hold = gate()
    const { user } = await openForm()
    server.use(
      http.post(api('/v1/members'), async () => {
        await hold.opened
        return HttpResponse.json({ data: [], metadata: {} })
      }),
    )
    await fillIn(user, grace)
    await click(user, 'Create Member')

    expect(await screen.findByRole('button', { name: 'Saving...' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    await user.keyboard('{Escape}')
    expect(dialog('Create Member')).toBeInTheDocument()
    expect(screen.queryByText(UNSAVED)).not.toBeInTheDocument()

    hold.release()
    await expectClosed()
  })
})

describe('editing a member', () => {
  const openForm = async (member = ada) => {
    const page = await openMembers()
    await act(page.user, member, 'Edit')
    return page
  }

  it('starts from the current values, saves the new ones, and shows them in the list', async () => {
    const { user, backend } = await openForm()
    expect(dialog('Member Details')).toBeInTheDocument()
    expect(field('Name')).toHaveValue(ada.name)
    expect(field('Email')).toHaveValue(ada.email)
    expect(field('Timezone')).toHaveValue(ada.timezone)

    await fillIn(user, grace)
    await click(user, 'Update Member')

    expect(await screen.findByText('Successfully Updated Member...')).toBeVisible()
    await expectClosed()
    await waitFor(() => expect(names()).toEqual([bob.name, 'GRACE HOPPER']))
    expect(backend.sent('PATCH')).toEqual([{ method: 'PATCH', path: `/v1/members/${ada.id}`, body: grace }])
  })

  it.each([
    ['Name', ''],
    ['Name', '   '],
    ['Email', ''],
    ['Timezone', ''],
  ])('asks for a missing %s ("%s") before anything is sent', async (name, value) => {
    const { user, backend } = await openForm()
    await user.clear(field(name))
    if (value) await user.type(field(name), value)

    await click(user, 'Update Member')

    expect(screen.getByText(`${name} is required`)).toBeInTheDocument()
    expect(backend.sent('PATCH')).toHaveLength(0)
  })

  it('shows the values of the member that is opened, not of the one before', async () => {
    const { user } = await openForm(ada)
    await click(user, 'Cancel')
    await expectClosed()

    await act(user, bob, 'Edit')

    expect(field('Name')).toHaveValue(bob.name)
  })

  it('keeps the form open with the new values when the server refuses', async () => {
    const { user } = await openForm()
    await refill(user, 'Email', bob.email)

    await click(user, 'Update Member')

    expect(await screen.findByText('Duplicate value: email')).toBeVisible()
    expect(field('Email')).toHaveValue(bob.email)
  })
})

describe('leaving the form', () => {
  const forms = [
    ['create', (user: User) => click(user, 'Create New Member')],
    ['edit', (user: User) => act(user, ada, 'Edit')],
  ] as const

  describe.each(forms)('%s', (_name, open) => {
    it('closes at once when nothing was changed', async () => {
      const { user } = await openMembers()
      await open(user)

      await click(user, 'Cancel')

      await expectClosed()
      expect(screen.queryByText(UNSAVED)).not.toBeInTheDocument()
    })

    it('asks first when something was changed, and can go back to it or discard it', async () => {
      const { user, backend } = await openMembers()
      await open(user)
      const before = (field('Name') as HTMLInputElement).value
      await user.type(field('Name'), 'X')

      await user.keyboard('{Escape}')
      await user.click(
        within((await screen.findByText(UNSAVED)).closest('[role=dialog]') as HTMLElement).getByText('Cancel'),
      )
      await waitFor(() => expect(screen.queryByText(UNSAVED)).not.toBeInTheDocument())
      expect(field('Name')).toHaveValue(`${before}X`)

      await click(user, 'Cancel')
      await user.click(await screen.findByRole('button', { name: 'Discard Changes' }))
      await expectClosed()
      expect([...backend.sent('POST'), ...backend.sent('PATCH')]).toHaveLength(0)

      await open(user)
      expect(field('Name')).toHaveValue(before)
    })
  })

  it('does not count a value that was changed back', async () => {
    const { user } = await openMembers()
    await act(user, ada, 'Edit')
    await user.type(field('Name'), 'X{Backspace}')

    await click(user, 'Cancel')

    await expectClosed()
  })

  it('forgets the errors', async () => {
    const { user } = await openMembers()
    await click(user, 'Create New Member')
    await click(user, 'Create Member')
    await click(user, 'Cancel')
    await expectClosed()

    await click(user, 'Create New Member')

    expect(screen.queryByText('Name is required')).not.toBeInTheDocument()
  })
})

describe('deleting a member', () => {
  it('asks first, showing who it is, and then removes them', async () => {
    const { user, backend } = await openMembers()

    await act(user, ada, 'Delete')
    expect(within(dialog('Delete Member')).getByText(/Are you sure you want to delete this member\?/)).toBeVisible()
    expect(field('Name')).toHaveValue(ada.name)
    for (const name of ['Name', 'Email', 'Timezone']) expect(field(name)).toBeDisabled()
    expect(backend.sent('DELETE')).toHaveLength(0)

    await click(user, 'Delete Member')
    expect(await screen.findByText('Successfully Deleted Member...')).toBeVisible()
    await expectClosed()
    await waitFor(() => expect(names()).toEqual([bob.name]))
    expect(backend.sent('DELETE').map((r) => r.path)).toEqual([`/v1/members/${ada.id}`])
  })

  it('does nothing when cancelled', async () => {
    const { user, backend } = await openMembers()

    await act(user, ada, 'Delete')
    await click(user, 'Cancel')

    await expectClosed()
    expect(backend.sent('DELETE')).toHaveLength(0)
    expect(names()).toEqual([ada.name, bob.name])
  })

  it('keeps the member, and the question, when the server refuses', async () => {
    const { user } = await openMembers()
    failWith('delete', `/v1/members/${ada.id}`)

    await act(user, ada, 'Delete')
    await click(user, 'Delete Member')

    expect(await screen.findByText(SERVER_ERROR)).toBeVisible()
    expect(dialog('Delete Member')).toBeInTheDocument()
    expect(names()).toContain(ada.name)
  })
})

describe('the history of a member', () => {
  const change = {
    id: '1',
    action: 'UPDATE',
    changedAt: '2026-03-10T12:00:00.000Z',
    changedByUser: 'Bob',
    oldData: { name: 'ADA BYRON' },
    newData: { name: 'ADA LOVELACE' },
  }

  it('lists what was changed, when and by whom, without a way to save', async () => {
    const { user, backend } = await openMembers([{ ...ada, history: [change] }])

    await act(user, ada, 'History')

    const inDialog = within(dialog('Member History'))
    const [, first, ...others] = await inDialog.findAllByRole('row')
    expect(others).toHaveLength(0)
    expect(
      within(first)
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual(['UPDATE', '2026-03-10', 'Bob', '{"name":"ADA BYRON"}', '{"name":"ADA LOVELACE"}'])
    expect(backend.sent('GET').map((r) => r.path)).toContain(`/v1/members/${ada.id}?includeHistory=true`)
    expect(field('Name')).toBeDisabled()
    expect(inDialog.getAllByRole('button').map((b) => b.textContent)).toEqual(['Close'])

    await click(user, 'Close')
    await expectClosed()
  })

  it('says so when there is none', async () => {
    const { user } = await openMembers([ada])

    await act(user, ada, 'History')

    expect(await screen.findByText('No history')).toBeInTheDocument()
  })

  it('explains the problem when it cannot be loaded', async () => {
    const { user } = await openMembers()
    failWith('get', `/v1/members/${ada.id}`)

    await act(user, ada, 'History')

    expect(await within(dialog('Member History')).findByText(/Couldn’t load the history:/)).toBeVisible()
    expect(screen.queryByText('No history')).not.toBeInTheDocument()
  })
})
