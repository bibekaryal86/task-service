import { describe, expect, it } from 'vitest'

import { formatDate, formatDateTime, formatDayTitle, formatTime, formatTimeDate, parseApiDate } from './dateUtils.ts'

// All zone-based assertions pass an explicit IANA zone, so results never depend on the machine's timezone.
// Tests that use local-time Dates (formatTime etc.) build them with the local constructor for the same reason.

describe('parseApiDate', () => {
  it.each([null, undefined, ''])('returns null for %j', (value) => {
    expect(parseApiDate(value)).toBeNull()
  })

  it('returns null for an unparseable string', () => {
    expect(parseApiDate('not a date')).toBeNull()
  })

  it('parses an ISO string into the matching instant', () => {
    expect(parseApiDate('2026-03-05T12:34:56Z')?.toISOString()).toBe('2026-03-05T12:34:56.000Z')
  })
})

describe('formatDateTime', () => {
  const iso = '2026-03-05T12:34:56Z'

  it('formats in UTC', () => {
    expect(formatDateTime(iso, 'UTC')).toBe('2026-03-05 12:34:56')
  })

  it.each([
    ['Asia/Tokyo', '2026-03-05 21:34:56'],
    ['America/New_York', '2026-03-05 07:34:56'], // EST (UTC-5) in early March
  ])('converts to %s', (zone, expected) => {
    expect(formatDateTime(iso, zone)).toBe(expected)
  })

  it('respects daylight saving time', () => {
    expect(formatDateTime('2026-07-01T12:00:00Z', 'America/New_York')).toBe('2026-07-01 08:00:00') // EDT (UTC-4)
  })

  it('rolls the date forward when the zone is ahead of UTC', () => {
    expect(formatDateTime('2026-03-05T23:30:00Z', 'Asia/Tokyo')).toBe('2026-03-06 08:30:00')
  })

  it('renders midnight as 00, not 24', () => {
    expect(formatDateTime('2026-03-05T00:00:00Z', 'UTC')).toBe('2026-03-05 00:00:00')
  })

  it('returns only the date when dateOnly is true', () => {
    expect(formatDateTime(iso, 'Asia/Tokyo', true)).toBe('2026-03-05')
  })

  it.each([null, undefined, '', 'garbage'])('returns the placeholder for %j', (value) => {
    expect(formatDateTime(value, 'UTC')).toBe('—')
  })

  it('falls back to the local zone for an invalid zone name', () => {
    expect(formatDateTime(iso, 'Mars/Olympus')).toBe(formatDateTime(iso, undefined))
  })
})

describe('formatDate', () => {
  describe('with a Date', () => {
    const date = new Date(Date.UTC(2026, 2, 5, 23, 30))

    it('includes the time by default', () => {
      expect(formatDate(date, 'UTC')).toBe('2026-03-05 23:30')
    })

    it('omits the time when includeTime is false', () => {
      expect(formatDate(date, 'UTC', false)).toBe('2026-03-05')
    })

    it('applies the zone', () => {
      expect(formatDate(date, 'Asia/Tokyo')).toBe('2026-03-06 08:30')
    })

    it('uses local time when no zone is given', () => {
      expect(formatDate(new Date(2026, 2, 5, 7, 4))).toBe('2026-03-05 07:04')
    })

    // BUG: an invalid Date makes Intl's formatToParts throw a RangeError instead of returning the placeholder.
    // it.fails passes while the bug exists and starts failing once it is fixed. Then change it.fails to it.
    it.fails('returns the placeholder for an invalid Date', () => {
      expect(formatDate(new Date('invalid'), 'UTC')).toBe('—')
    })
  })

  describe('with a string', () => {
    it('passes a date-only string through unchanged, regardless of zone', () => {
      expect(formatDate('2026-03-05', 'Asia/Tokyo')).toBe('2026-03-05')
      expect(formatDate('2026-03-05', 'America/Los_Angeles')).toBe('2026-03-05')
    })

    it('converts an ISO timestamp to a date in the given zone', () => {
      expect(formatDate('2026-03-05T23:30:00Z', 'Asia/Tokyo')).toBe('2026-03-06')
    })

    it('always returns the date only for timestamp strings (includeTime is ignored)', () => {
      expect(formatDate('2026-03-05T23:30:00Z', 'UTC', true)).toBe('2026-03-05')
    })

    it.each([null, undefined, '', 'garbage'])('returns the placeholder for %j', (value) => {
      expect(formatDate(value, 'UTC')).toBe('—')
    })
  })
})

describe('formatTime', () => {
  it('formats a 24-hour time with zero padding', () => {
    expect(formatTime(new Date(2026, 2, 5, 9, 5))).toBe('09:05')
    expect(formatTime(new Date(2026, 2, 5, 14, 30))).toBe('14:30')
  })

  it('formats midnight as 00:xx', () => {
    expect(formatTime(new Date(2026, 2, 5, 0, 5))).toBe('00:05')
  })
})

describe('formatTimeDate', () => {
  it('formats a short month, day and 24-hour time', () => {
    expect(formatTimeDate(new Date(2026, 2, 5, 14, 30))).toBe('Mar 5, 14:30')
  })
})

describe('formatDayTitle', () => {
  it('formats weekday, month, day and year', () => {
    expect(formatDayTitle(new Date(2026, 0, 14))).toBe('Wednesday, January 14, 2026')
  })
})
