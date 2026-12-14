import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

import { Footer } from './Footer'

const mockUseThemeStore = vi.hoisted(() => vi.fn())

vi.mock('@/stores', () => ({
  useThemeStore: mockUseThemeStore,
}))

vi.mock('@/constants', () => ({
  THEME_MODES: { LIGHT: 'light', DARK: 'dark' },
  COLORS: {
    BACKGROUND: { LIGHT: '#ffffff', DARK: '#121212' },
  },
}))

describe('Footer', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders copyright with the current year and name', () => {
    mockUseThemeStore.mockReturnValue({ mode: 'light' })
    render(<Footer />)
    const year = new Date().getFullYear()
    expect(screen.getByText(new RegExp(`${year}.*Bibek Aryal`))).toBeInTheDocument()
  })

  it('renders the app name', () => {
    mockUseThemeStore.mockReturnValue({ mode: 'light' })
    render(<Footer />)
    expect(screen.getByText('Tasks Mgmt System')).toBeInTheDocument()
  })

  it('renders in light mode without crashing', () => {
    mockUseThemeStore.mockReturnValue({ mode: 'light' })
    const { container } = render(<Footer />)
    expect(screen.getByText('Tasks Mgmt System')).toBeInTheDocument()
    expect(container.firstChild).toBeInTheDocument()
  })

  it('renders in dark mode without crashing', () => {
    mockUseThemeStore.mockReturnValue({ mode: 'dark' })
    render(<Footer />)
    expect(screen.getByText('Tasks Mgmt System')).toBeInTheDocument()
    expect(screen.getByText(/Bibek Aryal/)).toBeInTheDocument()
  })

  it('updates the year when the date changes', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2031-01-01T12:00:00Z'))
    mockUseThemeStore.mockReturnValue({ mode: 'light' })
    render(<Footer />)
    expect(screen.getByText(/2031.*Bibek Aryal/)).toBeInTheDocument()
    vi.useRealTimers()
  })
})
