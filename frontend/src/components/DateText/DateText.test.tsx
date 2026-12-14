import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

import { DateText } from './DateText'

const mockParseApiDate = vi.hoisted(() => vi.fn())
const mockFormatDate = vi.hoisted(() => vi.fn())
const mockFormatDateTime = vi.hoisted(() => vi.fn())

vi.mock('@/utils', () => ({
  parseApiDate: mockParseApiDate,
  formatDate: mockFormatDate,
  formatDateTime: mockFormatDateTime,
}))

describe('DateText', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockFormatDate.mockReturnValue('Jan 15, 2026')
    mockFormatDateTime.mockReturnValue('Jan 15, 2026, 10:30 AM')
  })

  it('renders an em dash when value is null', () => {
    mockParseApiDate.mockReturnValue(null)
    render(<DateText value={null} />)
    expect(screen.getByText('—')).toBeInTheDocument()
    expect(mockFormatDate).not.toHaveBeenCalled()
    expect(mockFormatDateTime).not.toHaveBeenCalled()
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

  it('renders formatted date-time by default inside a <time> element', () => {
    const date = new Date('2026-01-15T10:30:00.000Z')
    mockParseApiDate.mockReturnValue(date)
    render(<DateText value='2026-01-15T10:30:00Z' />)

    const time = screen.getByText('Jan 15, 2026, 10:30 AM')
    expect(time.tagName).toBe('TIME')
    expect(time).toHaveAttribute('dateTime', date.toISOString())
    expect(time).toHaveAttribute('title', `${date.toISOString()} (UTC)`)
    expect(mockFormatDateTime).toHaveBeenCalledWith('2026-01-15T10:30:00Z', undefined)
    expect(mockFormatDate).not.toHaveBeenCalled()
  })

  it('renders date-only format when dateOnly is true', () => {
    mockParseApiDate.mockReturnValue(new Date('2026-01-15T10:30:00.000Z'))
    render(<DateText value='2026-01-15T10:30:00Z' dateOnly />)
    expect(screen.getByText('Jan 15, 2026')).toBeInTheDocument()
    expect(mockFormatDate).toHaveBeenCalledWith('2026-01-15T10:30:00Z', undefined)
    expect(mockFormatDateTime).not.toHaveBeenCalled()
  })

  it('forwards zone to the formatters', () => {
    mockParseApiDate.mockReturnValue(new Date('2026-01-15T10:30:00.000Z'))
    render(<DateText value='2026-01-15T10:30:00Z' zone='America/Denver' />)
    expect(mockFormatDateTime).toHaveBeenCalledWith('2026-01-15T10:30:00Z', 'America/Denver')

    vi.clearAllMocks()
    mockParseApiDate.mockReturnValue(new Date('2026-01-15T10:30:00.000Z'))
    render(<DateText value='2026-01-15T10:30:00Z' zone='America/Denver' dateOnly />)
    expect(mockFormatDate).toHaveBeenCalledWith('2026-01-15T10:30:00Z', 'America/Denver')
  })
})
