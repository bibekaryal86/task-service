import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useMobileListener, useMobileStore } from './useMobileStore'

const isMobile = () => useMobileStore.getState().isMobile

// jsdom has no matchMedia. This stub lets a test pick the initial match and flip it later.
const stubMatchMedia = (initial: boolean) => {
  let matches = initial
  const listeners = new Set<() => void>()
  const queries: string[] = []

  window.matchMedia = vi.fn((query: string) => {
    queries.push(query)
    return {
      get matches() {
        return matches
      },
      media: query,
      onchange: null,
      addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
      addListener: (listener: () => void) => listeners.add(listener),
      removeListener: (listener: () => void) => listeners.delete(listener),
      dispatchEvent: () => false,
    }
  }) as unknown as typeof window.matchMedia

  return {
    queries,
    setMatches: (next: boolean) => {
      matches = next
      act(() => listeners.forEach((listener) => listener()))
    },
  }
}

beforeEach(() => {
  useMobileStore.setState(useMobileStore.getInitialState(), true)
})

afterEach(() => {
  // @ts-expect-error restoring jsdom's default of having no matchMedia
  delete window.matchMedia
})

describe('useMobileStore', () => {
  it('defaults to not mobile', () => {
    expect(isMobile()).toBe(false)
  })

  it('setIsMobile updates the flag', () => {
    useMobileStore.getState().setIsMobile(true)
    expect(isMobile()).toBe(true)

    useMobileStore.getState().setIsMobile(false)
    expect(isMobile()).toBe(false)
  })
})

describe('useMobileListener', () => {
  it('sets isMobile to true when the viewport matches the small breakpoint', () => {
    stubMatchMedia(true)

    renderHook(() => useMobileListener())

    expect(isMobile()).toBe(true)
  })

  it('leaves isMobile false on a larger viewport', () => {
    stubMatchMedia(false)

    renderHook(() => useMobileListener())

    expect(isMobile()).toBe(false)
  })

  it('queries a max-width media query (the theme "down sm" breakpoint)', () => {
    const media = stubMatchMedia(false)

    renderHook(() => useMobileListener())

    expect(media.queries.some((q) => q.includes('max-width'))).toBe(true)
  })

  it('follows the viewport as it crosses the breakpoint', () => {
    const media = stubMatchMedia(false)
    renderHook(() => useMobileListener())
    expect(isMobile()).toBe(false)

    media.setMatches(true)
    expect(isMobile()).toBe(true)

    media.setMatches(false)
    expect(isMobile()).toBe(false)
  })
})
