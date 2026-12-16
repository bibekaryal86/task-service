import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

import { DateText } from './DateText'

const mockParseApiDate = vi.hoisted(() => vi.fn())
const mockFormatDate = vi.hoisted(() => vi.fn())

vi.mock('@/utils', () => ({
  parseApiDate: mockParseApiDate,
  formatDate: mockFormatDate,
}))

describe('DateText', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockFormatDate.mockReturnValue('Jan 15, 2026')
  })

  it('renders an em dash when value is null', () => {
    mockParseApiDate.mockReturnValue(null)
    render(<DateText value={null} />)
    expect(screen.getByText('—')).toBeInTheDocument()
    expect(mockFormatDate).not.toHaveBeenCalled()
  })

  it('renders an em dash when value is undefined', () => {
    mockParseApiDate.mockReturnValue(null)
    render(<DateText value={undefined} />)
    expect(screen.getByText('—')).toBeInTheDocument()
  })

  it('renders an em dash when parseApiDate returns null for an invalid value', () => {
    mockParseApiDate.mockReturnValue(null)
    render(<DateText value='not-a-date' />)
    expect(screen.getByText('—')).toBeInTheDocument()
    expect(mockParseApiDate).toHaveBeenCalledWith('not-a-date')
  })

  it('renders date-only format when includeTime is false', () => {
    mockParseApiDate.mockReturnValue(new Date('2026-01-15T10:30:00.000Z'))
    render(<DateText value='2026-01-15T10:30:00Z' includeTime={false} />)
    expect(screen.getByText('Jan 15, 2026')).toBeInTheDocument()
    expect(mockFormatDate).toHaveBeenCalledWith('2026-01-15T10:30:00Z', undefined, false)
  })

  it('forwards zone to the formatters', () => {
    mockParseApiDate.mockReturnValue(new Date('2026-01-15T10:30:00.000Z'))
    render(<DateText value='2026-01-15T10:30:00Z' zone='America/Denver' />)
    expect(mockFormatDate).toHaveBeenCalledWith('2026-01-15T10:30:00Z', 'America/Denver', false)

    vi.clearAllMocks()
    mockParseApiDate.mockReturnValue(new Date('2026-01-15T10:30:00.000Z'))
    render(<DateText value='2026-01-15T10:30:00Z' zone='America/Denver' includeTime={true} />)
    expect(mockFormatDate).toHaveBeenCalledWith('2026-01-15T10:30:00Z', 'America/Denver', true)
  })
})
