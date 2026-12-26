import { renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useMembers } from './membersContext'
import { MembersContextProvider } from './MembersContextProvider'

import { MEMBER_PALETTE, UNKNOWN_COLOR, unknownMember } from '@/constants'

// The provider's two inputs are mocked: the members query and the signed-in user from the auth store.
const mocks = vi.hoisted(() => ({
  useReadMembers: vi.fn(),
  authState: { authToken: null as { profile: { email: string } } | null, isAuthenticated: false },
}))

vi.mock('@/queries', () => ({ useReadMembers: mocks.useReadMembers }))
vi.mock('@/stores', () => ({
  useAuthStore: (selector: (state: typeof mocks.authState) => unknown) => selector(mocks.authState),
}))

interface TestMember {
  id: string
  name: string
  email: string
}

const member = (id: string, email = `${id}@example.com`): TestMember => ({ id, name: `Member ${id}`, email })

const queryResult = (members: TestMember[] | undefined, extra: Record<string, unknown> = {}) => ({
  data: members ? { members } : undefined,
  isLoading: false,
  error: null,
  ...extra,
})

const signIn = (email: string) => {
  mocks.authState.authToken = { profile: { email } }
}

const wrapper = ({ children }: { children: ReactNode }) => <MembersContextProvider>{children}</MembersContextProvider>
const renderMembers = () => renderHook(() => useMembers(), { wrapper })

const colorOf = (members: TestMember[], id: string) => {
  mocks.useReadMembers.mockReturnValue(queryResult(members))
  return renderMembers().result.current.getMember(id).color
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.authState.authToken = null
  mocks.authState.isAuthenticated = false
  mocks.useReadMembers.mockReturnValue(queryResult(undefined))
})

describe('MembersContextProvider', () => {
  it.each([true, false])('loads the members only for a signed-in user (signed in: %s)', (isAuthenticated) => {
    mocks.authState.isAuthenticated = isAuthenticated

    renderMembers()

    expect(mocks.useReadMembers).toHaveBeenLastCalledWith(isAuthenticated)
  })

  describe('members', () => {
    it('wraps each member with a color, preserving order and the member objects', () => {
      const [ada, bob] = [member('m1'), member('m2')]
      mocks.useReadMembers.mockReturnValue(queryResult([ada, bob]))

      const { members } = renderMembers().result.current

      expect(members.map((m) => m.member)).toEqual([ada, bob])
      expect(members[0].member).toBe(ada)
    })

    it('is an empty list while the members have not loaded', () => {
      expect(renderMembers().result.current.members).toEqual([])
    })
  })

  describe('member colors', () => {
    it('always come from the palette', () => {
      const members = Array.from({ length: 25 }, (_, i) => member(`member-${i}`))
      mocks.useReadMembers.mockReturnValue(queryResult(members))

      for (const { color } of renderMembers().result.current.members) expect(MEMBER_PALETTE).toContain(color)
    })

    it('are stable: the same member gets the same color on every render', () => {
      mocks.useReadMembers.mockReturnValue(queryResult([member('m1')]))
      const { result, rerender } = renderMembers()
      const before = result.current.getMember('m1').color

      rerender()

      expect(result.current.getMember('m1').color).toBe(before)
    })

    it('depend only on the member id, not on who else is in the list or in what order', () => {
      const [a, b, c] = [member('alpha'), member('bravo'), member('charlie')]

      const alone = colorOf([b], 'bravo')

      expect(colorOf([a, b, c], 'bravo')).toBe(alone)
      expect(colorOf([c, b, a], 'bravo')).toBe(alone)
    })

    // Colors are visible to users, so changing the hash would reshuffle everyone's color. These hash values were
    // computed from the current algorithm (h = h * 31 + charCode, unsigned 32-bit). If you change the algorithm on
    // purpose, recompute them. The palette itself can change freely, because the index is taken modulo its length.
    it.each([
      ['m1', 3428],
      ['alpha', 92909918],
      ['bravo', 93998218],
      ['7f3a9c1e-5b2d-4e8a-9c6f-0d1e2f3a4b5c', 4089265538],
    ])('keeps the existing color assignment for %s', (id, hash) => {
      expect(colorOf([member(id)], id)).toBe(MEMBER_PALETTE[hash % MEMBER_PALETTE.length])
    })

    it('are spread across the palette rather than collapsing to one color', () => {
      const members = Array.from({ length: 30 }, (_, i) => member(`member-${i}`))
      mocks.useReadMembers.mockReturnValue(queryResult(members))

      const colors = new Set(renderMembers().result.current.members.map((m) => m.color))

      expect(colors.size).toBeGreaterThan(1)
    })
  })

  describe('me', () => {
    it('is the id of the member whose email matches the signed-in user', () => {
      mocks.useReadMembers.mockReturnValue(
        queryResult([member('m1', 'ada@example.com'), member('m2', 'bob@example.com')]),
      )
      signIn('bob@example.com')

      expect(renderMembers().result.current.me).toBe('m2')
    })

    it('does not depend on the case of either email', () => {
      mocks.useReadMembers.mockReturnValue(queryResult([member('m1', 'Ada@Example.com')]))
      signIn('ADA@example.com')

      expect(renderMembers().result.current.me).toBe('m1')
    })

    it('is empty when no member has the signed-in email', () => {
      mocks.useReadMembers.mockReturnValue(queryResult([member('m1', 'ada@example.com')]))
      signIn('nobody@example.com')

      expect(renderMembers().result.current.me).toBe('')
    })

    it('is empty when nobody is signed in', () => {
      mocks.useReadMembers.mockReturnValue(queryResult([member('m1', 'ada@example.com')]))

      expect(renderMembers().result.current.me).toBe('')
    })

    it('is empty while the members have not loaded', () => {
      signIn('ada@example.com')

      expect(renderMembers().result.current.me).toBe('')
    })
  })

  describe('getMember', () => {
    beforeEach(() => {
      mocks.useReadMembers.mockReturnValue(queryResult([member('m1'), member('m2')]))
    })

    it('returns the member together with its color', () => {
      const { members, getMember } = renderMembers().result.current

      expect(getMember('m2')).toBe(members[1])
    })

    it('matches a numeric id by its string form', () => {
      mocks.useReadMembers.mockReturnValue(queryResult([member('2')]))

      expect(renderMembers().result.current.getMember(2 as never).member.id).toBe('2')
    })

    it('falls back to the unknown member and unknown color for an id that is not in the list', () => {
      expect(renderMembers().result.current.getMember('missing')).toEqual({
        member: unknownMember,
        color: UNKNOWN_COLOR,
      })
    })

    it('falls back to the unknown member for everything while the members have not loaded', () => {
      mocks.useReadMembers.mockReturnValue(queryResult(undefined))

      expect(renderMembers().result.current.getMember('m1')).toEqual({ member: unknownMember, color: UNKNOWN_COLOR })
    })
  })

  describe('loading and error state', () => {
    it('passes isLoading through', () => {
      mocks.useReadMembers.mockReturnValue(queryResult(undefined, { isLoading: true }))

      expect(renderMembers().result.current.isLoading).toBe(true)
    })

    it('passes the error through', () => {
      const error = new Error('boom')
      mocks.useReadMembers.mockReturnValue(queryResult(undefined, { error }))

      expect(renderMembers().result.current.error).toBe(error)
    })
  })

  describe('memoization', () => {
    const data = { members: [member('m1', 'ada@example.com')] }
    const stableResult = (extra: Record<string, unknown> = {}) => ({ data, isLoading: false, error: null, ...extra })

    it('keeps the same context value across re-renders when nothing changed', () => {
      mocks.useReadMembers.mockReturnValue(stableResult())
      const { result, rerender } = renderMembers()
      const first = result.current

      rerender()

      expect(result.current).toBe(first)
    })

    it.each([
      ['the members data', () => mocks.useReadMembers.mockReturnValue(stableResult({ data: { members: [] } }))],
      ['the loading flag', () => mocks.useReadMembers.mockReturnValue(stableResult({ isLoading: true }))],
      ['the error', () => mocks.useReadMembers.mockReturnValue(stableResult({ error: new Error('boom') }))],
      ['the signed-in email', () => signIn('ada@example.com')],
    ])('produces a new context value when %s changes', (_name, change) => {
      mocks.useReadMembers.mockReturnValue(stableResult())
      const { result, rerender } = renderMembers()
      const first = result.current

      change()
      rerender()

      expect(result.current).not.toBe(first)
    })

    it('recomputes me when the user signs in after the members loaded', () => {
      mocks.useReadMembers.mockReturnValue(stableResult())
      const { result, rerender } = renderMembers()
      expect(result.current.me).toBe('')

      signIn('ada@example.com')
      rerender()

      expect(result.current.me).toBe('m1')
    })
  })
})
