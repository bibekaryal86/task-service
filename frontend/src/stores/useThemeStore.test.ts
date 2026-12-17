import { beforeEach, describe, expect, it } from 'vitest'

import { useThemeStore } from './useThemeStore'

import { STORAGE_KEYS, THEME_MODES } from '@/constants'

const mode = () => useThemeStore.getState().mode
const stored = () => {
  const raw = sessionStorage.getItem(STORAGE_KEYS.THEME)
  return raw ? JSON.parse(raw) : null
}

beforeEach(() => {
  useThemeStore.setState(useThemeStore.getInitialState(), true)
  sessionStorage.clear() // the reset above is itself persisted, so clear afterwards
  localStorage.clear()
})

describe('useThemeStore', () => {
  it('defaults to the light theme', () => {
    expect(mode()).toBe(THEME_MODES.LIGHT)
  })

  describe('toggleTheme', () => {
    it('switches light to dark and back', () => {
      useThemeStore.getState().toggleTheme()
      expect(mode()).toBe(THEME_MODES.DARK)

      useThemeStore.getState().toggleTheme()
      expect(mode()).toBe(THEME_MODES.LIGHT)
    })
  })

  describe('setTheme', () => {
    it('sets the mode explicitly', () => {
      useThemeStore.getState().setTheme(THEME_MODES.DARK)
      expect(mode()).toBe(THEME_MODES.DARK)
    })

    it('is idempotent', () => {
      useThemeStore.getState().setTheme(THEME_MODES.DARK)
      useThemeStore.getState().setTheme(THEME_MODES.DARK)
      expect(mode()).toBe(THEME_MODES.DARK)
    })
  })

  describe('persistence', () => {
    it('saves the mode to sessionStorage, not localStorage', () => {
      useThemeStore.getState().setTheme(THEME_MODES.DARK)

      expect(stored().state).toEqual({ mode: THEME_MODES.DARK })
      expect(localStorage.length).toBe(0)
    })

    it('saves a toggle as well', () => {
      useThemeStore.getState().toggleTheme()

      expect(stored().state.mode).toBe(THEME_MODES.DARK)
    })

    it('restores the saved mode on rehydrate', async () => {
      sessionStorage.setItem(STORAGE_KEYS.THEME, JSON.stringify({ state: { mode: THEME_MODES.DARK }, version: 0 }))

      await useThemeStore.persist.rehydrate()

      expect(mode()).toBe(THEME_MODES.DARK)
    })

    it('keeps the default when nothing is saved', async () => {
      await useThemeStore.persist.rehydrate()

      expect(mode()).toBe(THEME_MODES.LIGHT)
    })

    it('does not load a theme saved in localStorage', async () => {
      localStorage.setItem(STORAGE_KEYS.THEME, JSON.stringify({ state: { mode: THEME_MODES.DARK }, version: 0 }))

      await useThemeStore.persist.rehydrate()

      expect(mode()).toBe(THEME_MODES.LIGHT)
    })
  })
})
