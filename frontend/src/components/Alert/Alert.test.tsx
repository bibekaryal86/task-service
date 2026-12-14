import { render, screen, fireEvent, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

import { Alert } from './Alert'

const mockHideAlert = vi.fn()
const mockResetAlertState = vi.fn()
const mockUseAlertStore = vi.hoisted(() => vi.fn())

vi.mock('@/stores', () => ({
  useAlertStore: mockUseAlertStore,
}))

vi.mock('@/constants', () => ({
  INVALID_SESSION: 'Your session has expired. Please log in again.',
}))

const INVALID_SESSION_TEXT = 'Your session has expired. Please log in again.'

function setupStore(overrides: Record<string, unknown> = {}) {
  mockUseAlertStore.mockReturnValue({
    isOpen: true,
    messageType: 'success',
    messageText: 'Saved successfully',
    hideAlert: mockHideAlert,
    resetAlertState: mockResetAlertState,
    ...overrides,
  })
}

describe('Alert', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('renders nothing when alert is closed', () => {
    setupStore({ isOpen: false })
    const { container } = render(<Alert />)
    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing when messageType is missing', () => {
    setupStore({ messageType: undefined })
    const { container } = render(<Alert />)
    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing when messageText is missing', () => {
    setupStore({ messageText: '' })
    const { container } = render(<Alert />)
    expect(container).toBeEmptyDOMElement()
  })

  it('renders the message with the correct severity', () => {
    setupStore({ messageType: 'error', messageText: 'Something went wrong' })
    render(<Alert />)
    expect(screen.getByText('Something went wrong')).toBeInTheDocument()
    // MUI Alert renders role="alert"
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })

  it('renders success, warning and info severities', () => {
    const { rerender } = render(<Alert />)
    for (const [type, text] of [
      ['success', 'Done'],
      ['warning', 'Be careful'],
      ['info', 'FYI'],
    ] as const) {
      setupStore({ messageType: type, messageText: text })
      rerender(<Alert />)
      expect(screen.getByText(text)).toBeInTheDocument()
    }
  })

  it('close button hides the alert immediately and resets state after 300ms', async () => {
    vi.useFakeTimers()
    setupStore({ messageType: 'success', messageText: 'Saved' })
    render(<Alert />)

    fireEvent.click(screen.getByLabelText(/close/i))

    expect(mockHideAlert).toHaveBeenCalledTimes(1)
    expect(mockResetAlertState).not.toHaveBeenCalled()

    await act(async () => {
      vi.advanceTimersByTime(299)
    })
    expect(mockResetAlertState).not.toHaveBeenCalled()

    await act(async () => {
      vi.advanceTimersByTime(1)
    })
    expect(mockResetAlertState).toHaveBeenCalledTimes(1)
  })

  it('auto-hides a normal message after 10s', async () => {
    vi.useFakeTimers()
    setupStore({ messageType: 'success', messageText: 'Saved' })
    render(<Alert />)
    expect(screen.getByText('Saved')).toBeInTheDocument()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000)
    })
    // Snackbar onClose -> close() -> hideAlert()
    expect(mockHideAlert).toHaveBeenCalled()
  })

  it('keeps an INVALID_SESSION message visible past 10s', async () => {
    vi.useFakeTimers()
    setupStore({ messageType: 'error', messageText: INVALID_SESSION_TEXT })
    render(<Alert />)
    expect(screen.getByText(INVALID_SESSION_TEXT)).toBeInTheDocument()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000)
    })
    // autoHideDuration is 1_000_000 for INVALID_SESSION, so hideAlert
    // should NOT have been called yet via auto-hide.
    expect(mockHideAlert).not.toHaveBeenCalled()
    expect(screen.getByText(INVALID_SESSION_TEXT)).toBeInTheDocument()
  })
})
