import { renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { UNKNOWN_COLOR, unknownMember } from '@/constants'
import type { MembersContextValue } from '@/types'

import { MembersContext, useMembers } from './membersContext'

describe('MembersContext default value', () => {
  const defaults = () => renderHook(() => useMembers()).result.current

  it('is empty, idle and error-free', () => {
    expect(defaults()).toMatchObject({ me: '', members: [], isLoading: false, error: null })
  })

  it('resolves any id to the unknown member, keeping the requested id', () => {
    expect(defaults().getMember('abc')).toEqual({ member: { ...unknownMember, id: 'abc' }, color: UNKNOWN_COLOR })
  })
})

describe('useMembers', () => {
  it('returns the value supplied by the nearest provider', () => {
    const value = { me: 'm1', members: [], getMember: vi.fn(), isLoading: true, error: null } as MembersContextValue
    const wrapper = ({ children }: { children: ReactNode }) => (
      <MembersContext.Provider value={value}>{children}</MembersContext.Provider>
    )

    const { result } = renderHook(() => useMembers(), { wrapper })

    expect(result.current).toBe(value)
  })

  // The "must be used within a MembersProvider" guard in useMembers can never fire, because createContext was given a
  // default value, so the context is never falsy. Outside a provider the hook silently returns the empty defaults.
  // To make it throw, create the context with `undefined` as its default instead. Then replace this test.
  it('returns the empty defaults, rather than throwing, outside a provider', () => {
    expect(() => renderHook(() => useMembers())).not.toThrow()
  })
})
