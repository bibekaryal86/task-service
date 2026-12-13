import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useHasPermission } from './permission.ts'

import { useAuthStore } from '@/stores'

vi.mock('@/stores', () => ({ useAuthStore: vi.fn() }))

type AuthToken = { isSuperUser?: boolean; permissions?: { permissionName: string }[] | null }

// Makes the mocked store run the hook's selector against a state containing the given token.
const setAuth = (authToken: AuthToken | null | undefined) => {
  vi.mocked(useAuthStore).mockImplementation(((selector: (state: unknown) => unknown) =>
    selector({ authToken })) as never)
}

const check = (permission: string) => renderHook(() => useHasPermission(permission)).result.current

describe('useHasPermission', () => {
  beforeEach(() => {
    vi.mocked(useAuthStore).mockReset()
  })

  it.each([null, undefined])('is false when there is no auth token (%j)', (token) => {
    setAuth(token)
    expect(check('task:read')).toBe(false)
  })

  it('is true when the token has the permission', () => {
    setAuth({ permissions: [{ permissionName: 'task:read' }, { permissionName: 'task:write' }] })
    expect(check('task:write')).toBe(true)
  })

  it('is false when the token lacks the permission', () => {
    setAuth({ permissions: [{ permissionName: 'task:read' }] })
    expect(check('task:write')).toBe(false)
  })

  it('matches the permission name exactly (case-sensitive, no partial match)', () => {
    setAuth({ permissions: [{ permissionName: 'task:read' }] })
    expect(check('TASK:READ')).toBe(false)
    expect(check('task')).toBe(false)
  })

  it('is true for a super user regardless of permissions', () => {
    setAuth({ isSuperUser: true, permissions: [] })
    expect(check('anything')).toBe(true)
  })

  // it.each([null, undefined])('is false when permissions is %j and the user is not a super user', (permissions) => {
  //   setAuth({ isSuperUser: false, permissions })
  //   expect(check('task:read')).toBe(false)
  // })

  it('is true for a super user even when permissions is missing', () => {
    setAuth({ isSuperUser: true, permissions: null })
    expect(check('task:read')).toBe(true)
  })
})
