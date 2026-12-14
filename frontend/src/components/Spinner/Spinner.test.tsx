import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

import { Spinner } from './Spinner'

const mockSpinner = vi.hoisted(() => ({ isLoading: false }))

vi.mock('@/stores', () => ({
  useSpinnerStore: () => ({ isLoading: mockSpinner.isLoading }),
}))

describe('Spinner', () => {
  beforeEach(() => {
    mockSpinner.isLoading = false
  })

  it('shows a progress indicator when loading', () => {
    mockSpinner.isLoading = true
    render(<Spinner />)
    expect(screen.getByRole('progressbar')).toBeInTheDocument()
  })

  it('hides the progress indicator when not loading', () => {
    mockSpinner.isLoading = false
    render(<Spinner />)
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it('renders a Backdrop when loading', () => {
    mockSpinner.isLoading = true
    const { container } = render(<Spinner />)
    expect(container.querySelector('.MuiBackdrop-root')).toBeInTheDocument()
  })
})
