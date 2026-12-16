import { describe, expect, it } from 'vitest'

import { formatDate, formatDayTitle, parseApiDate } from './dateUtils.ts'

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

describe('formatDate', () => {
  const iso = '2026-03-05T12:34:56Z'
  const date = new Date(Date.UTC(2026, 2, 5, 23, 30))

  describe('API date strings', () => {
    it('includes seconds by default when includeTime and includeSeconds are true', () => {
      expect(formatDate(iso, 'UTC', true, true)).toBe('2026-03-05 12:34:56')
    })

    it('formats date and time without seconds', () => {
      expect(formatDate(iso, 'UTC', true)).toBe('2026-03-05 12:34')
    })

    it('returns only the date by default', () => {
      expect(formatDate(iso, 'UTC')).toBe('2026-03-05')
    })

    it.each([
      ['Asia/Tokyo', '2026-03-05 21:34:56'],
      ['America/New_York', '2026-03-05 07:34:56'],
    ])('converts to %s', (zone, expected) => {
      expect(formatDate(iso, zone, true, true)).toBe(expected)
    })

    it('respects daylight saving time', () => {
      expect(formatDate('2026-07-01T12:00:00Z', 'America/New_York', true, true)).toBe('2026-07-01 08:00:00')
    })

    it('rolls the date forward when the zone is ahead of UTC', () => {
      expect(formatDate('2026-03-05T23:30:00Z', 'Asia/Tokyo', true, true)).toBe('2026-03-06 08:30:00')
    })

    it('renders midnight as 00, not 24', () => {
      expect(formatDate('2026-03-05T00:00:00Z', 'UTC', true, true)).toBe('2026-03-05 00:00:00')
    })

    it('returns date-only strings unchanged', () => {
      expect(formatDate('2026-03-05', 'Asia/Tokyo')).toBe('2026-03-05')
    })
  })

  describe('Date objects', () => {
    it('returns only the date by default', () => {
      expect(formatDate(date, 'UTC')).toBe('2026-03-05')
    })

    it('includes hours and minutes when includeTime is true', () => {
      expect(formatDate(date, 'UTC', true)).toBe('2026-03-05 23:30')
    })

    it('includes seconds when includeSeconds is true', () => {
      expect(formatDate(date, 'UTC', true, true)).toBe('2026-03-05 23:30:00')
    })

    it('omits the time when includeTime is false', () => {
      expect(formatDate(date, 'UTC', false, true)).toBe('2026-03-05')
    })

    it('applies the specified timezone', () => {
      expect(formatDate(date, 'Asia/Tokyo', true)).toBe('2026-03-06 08:30')
    })

    it('uses local time when no zone is given', () => {
      const localDate = new Date(2026, 2, 5, 7, 4)

      expect(formatDate(localDate)).toBe('2026-03-05')
      expect(formatDate(localDate, undefined, true)).toBe('2026-03-05 07:04')
    })

    it('returns the placeholder for an invalid Date', () => {
      expect(formatDate(new Date('invalid'), 'UTC')).toBe('—')
    })
  })

  describe('invalid and missing values', () => {
    it.each([null, undefined, '', 'garbage'])('returns the placeholder for %j', (value) => {
      expect(formatDate(value, 'UTC')).toBe('—')
    })

    it('falls back to the local zone for an invalid zone name', () => {
      expect(formatDate(iso, 'Mars/Olympus')).toBe(formatDate(iso, undefined))
    })
  })
})

describe('formatDayTitle', () => {
  it('formats weekday, month, day and year', () => {
    expect(formatDayTitle(new Date(2026, 0, 14))).toBe('Wednesday, January 14, 2026')
  })
})
