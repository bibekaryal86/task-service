import { describe, expect, it } from 'vitest'

import { addDaysISO, formatDate, formatDayTitle, moveToDay, parseApiDate, toIsoDate, toISODate } from './dateUtils.ts'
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

describe('toISODate', () => {
  it('formats a date as YYYY-MM-DD', () => {
    expect(toISODate(new Date(2026, 2, 5))).toBe('2026-03-05')
  })

  it.each([
    [new Date(2026, 0, 5), '2026-01-05'],
    [new Date(2026, 0, 15), '2026-01-15'],
    [new Date(2026, 8, 9), '2026-09-09'],
    [new Date(2026, 11, 31), '2026-12-31'],
    [new Date(2024, 1, 29), '2024-02-29'],
  ])('pads single-digit month and day: %s -> %s', (date, expected) => {
    expect(toISODate(date)).toBe(expected)
  })

  it('uses the local calendar date, not UTC', () => {
    // 23:30 local can be the next day in UTC, but the local date wins
    expect(toISODate(new Date(2026, 2, 5, 23, 30))).toBe('2026-03-05')
    expect(toISODate(new Date(2026, 2, 5, 0, 30))).toBe('2026-03-05')
  })

  it('returns the same date regardless of time of day', () => {
    const hours = [0, 1, 11, 12, 23]
    for (const hour of hours) {
      expect(toISODate(new Date(2026, 5, 15, hour, 59, 59))).toBe('2026-06-15')
    }
  })

  it('handles year boundaries', () => {
    expect(toISODate(new Date(2025, 11, 31))).toBe('2025-12-31')
    expect(toISODate(new Date(2026, 0, 1))).toBe('2026-01-01')
  })

  it('handles leap day', () => {
    expect(toISODate(new Date(2024, 1, 29))).toBe('2024-02-29')
  })

  it('does not mutate the input date', () => {
    const date = new Date(2026, 2, 5, 12, 0, 0)
    toISODate(date)
    expect(date.getTime()).toBe(new Date(2026, 2, 5, 12, 0, 0).getTime())
  })

  it('returns NaN-NaN-NaN for an invalid Date', () => {
    expect(toISODate(new Date('invalid'))).toBe('NaN-NaN-NaN')
  })
})

describe('toIsoDate', () => {
  it('converts a date-only value from local midnight to ISO', () => {
    expect(toIsoDate('2026-03-05')).toBe(new Date(2026, 2, 5).toISOString())
  })

  it('preserves a full ISO timestamp', () => {
    expect(toIsoDate('2026-03-05T10:00:00.000Z')).toBe('2026-03-05T10:00:00.000Z')
  })

  it('normalizes a timestamp with a timezone offset to UTC', () => {
    expect(toIsoDate('2026-03-05T12:34:56+02:00')).toBe('2026-03-05T10:34:56.000Z')
  })

  it.each([undefined, ''])('returns undefined for a missing value (%j)', (value) => {
    expect(toIsoDate(value)).toBeUndefined()
  })

  it('throws for an invalid date string', () => {
    expect(() => toIsoDate('not-a-date')).toThrow(RangeError)
  })
})

describe('addDaysISO', () => {
  it('returns the same date for 0 days', () => {
    expect(addDaysISO('2026-03-05', 0)).toBe('2026-03-05')
    expect(addDaysISO('2026-01-05', 0)).toBe('2026-01-05')
  })

  it.each([
    ['2026-03-05', 1, '2026-03-06'],
    ['2026-03-05', 7, '2026-03-12'],
    ['2026-03-05', 30, '2026-04-04'],
    ['2026-01-05', 1, '2026-01-06'],
    ['2026-12-15', 7, '2026-12-22'],
  ])('adds %i days: %s -> %s', (iso, days, expected) => {
    expect(addDaysISO(iso, days)).toBe(expected)
  })

  it.each([
    ['2026-03-05', -1, '2026-03-04'],
    ['2026-03-05', -7, '2026-02-26'],
    ['2026-03-05', -30, '2026-02-03'],
    ['2026-12-15', -7, '2026-12-08'],
    ['2026-12-15', -1, '2026-12-14'],
  ])('subtracts %i days: %s -> %s', (iso, days, expected) => {
    expect(addDaysISO(iso, days)).toBe(expected)
  })

  describe('month boundaries', () => {
    it.each([
      ['2026-01-31', 1, '2026-02-01'],
      ['2026-02-28', 1, '2026-03-01'],
      ['2026-03-01', -1, '2026-02-28'],
      ['2026-04-30', 1, '2026-05-01'],
      ['2026-05-01', -1, '2026-04-30'],
      ['2026-01-31', -1, '2026-01-30'],
    ])('crosses month: %s + %i -> %s', (iso, days, expected) => {
      expect(addDaysISO(iso, days)).toBe(expected)
    })
  })

  describe('year boundaries', () => {
    it.each([
      ['2026-12-31', 1, '2027-01-01'],
      ['2026-01-01', -1, '2025-12-31'],
      ['2025-12-31', 1, '2026-01-01'],
      ['2027-01-01', -1, '2026-12-31'],
    ])('crosses year: %s + %i -> %s', (iso, days, expected) => {
      expect(addDaysISO(iso, days)).toBe(expected)
    })
  })

  describe('leap years', () => {
    it.each([
      ['2024-02-28', 1, '2024-02-29'],
      ['2024-02-29', 1, '2024-03-01'],
      ['2024-03-01', -1, '2024-02-29'],
      ['2024-02-29', -1, '2024-02-28'],
      ['2026-02-28', 1, '2026-03-01'],
      ['2024-02-29', 365, '2025-02-28'],
    ])('handles leap day: %s + %i -> %s', (iso, days, expected) => {
      expect(addDaysISO(iso, days)).toBe(expected)
    })
  })

  describe('daylight saving transitions', () => {
    // The implementation parses at noon local time, so a 23h or 25h DST
    // day must not shift the calendar date. These cover US, EU, and AU.
    it.each([
      // US spring forward 2026-03-08
      ['2026-03-07', 1, '2026-03-08'],
      ['2026-03-07', 2, '2026-03-09'],
      ['2026-03-09', -1, '2026-03-08'],
      // US fall back 2026-11-01
      ['2026-10-31', 1, '2026-11-01'],
      ['2026-10-31', 2, '2026-11-02'],
      ['2026-11-02', -1, '2026-11-01'],
      // EU spring forward 2026-03-29
      ['2026-03-28', 1, '2026-03-29'],
      ['2026-03-28', 2, '2026-03-30'],
      // EU fall back 2026-10-25
      ['2026-10-24', 1, '2026-10-25'],
      ['2026-10-24', 2, '2026-10-26'],
      // AU fall back 2026-04-05, spring forward 2026-10-04
      ['2026-04-04', 1, '2026-04-05'],
      ['2026-10-03', 1, '2026-10-04'],
      ['2026-10-03', 2, '2026-10-05'],
    ])('stays correct across DST: %s + %i -> %s', (iso, days, expected) => {
      expect(addDaysISO(iso, days)).toBe(expected)
    })
  })

  describe('large offsets', () => {
    it.each([
      ['2026-01-01', 365, '2027-01-01'],
      ['2026-01-01', -365, '2025-01-01'],
      ['2026-03-05', 365, '2027-03-05'],
      ['2026-03-05', -365, '2025-03-05'],
    ])('handles %i days: %s -> %s', (iso, days, expected) => {
      expect(addDaysISO(iso, days)).toBe(expected)
    })
  })

  describe('round-trip', () => {
    it.each([
      ['2026-03-05', 7],
      ['2026-02-28', 1],
      ['2024-02-29', 365],
      ['2026-12-31', 1],
      ['2026-01-01', -30],
    ])('adding then subtracting %i returns %s', (iso, days) => {
      expect(addDaysISO(addDaysISO(iso, days), -days)).toBe(iso)
    })
  })

  describe('recurrence windows used by the task picker', () => {
    const today = '2026-12-15'

    it('complete window is today minus recurrence to today', () => {
      expect(addDaysISO(today, -7)).toBe('2026-12-08')
      expect(addDaysISO(today, 0)).toBe('2026-12-15')
    })

    it('reschedule window is tomorrow to today plus recurrence', () => {
      expect(addDaysISO(today, 1)).toBe('2026-12-16')
      expect(addDaysISO(today, 7)).toBe('2026-12-22')
    })

    it('recurrence of 1 only allows tomorrow for reschedule', () => {
      expect(addDaysISO(today, -1)).toBe('2026-12-14')
      expect(addDaysISO(today, 1)).toBe('2026-12-16')
    })

    it('recurrence of 30 crosses the year', () => {
      expect(addDaysISO(today, -30)).toBe('2026-11-15')
      expect(addDaysISO(today, 30)).toBe('2027-01-14')
    })
  })

  describe('format and purity', () => {
    it('always returns YYYY-MM-DD with leading zeros', () => {
      expect(addDaysISO('2026-01-05', 1)).toBe('2026-01-06')
      expect(addDaysISO('2026-01-05', 1)).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(addDaysISO('2026-09-09', 1)).toBe('2026-09-10')
    })

    it('is pure - same input gives same output', () => {
      expect(addDaysISO('2026-03-05', 7)).toBe(addDaysISO('2026-03-05', 7))
    })

    it('composes with toISODate', () => {
      const local = toISODate(new Date(2026, 11, 15))
      expect(local).toBe('2026-12-15')
      expect(addDaysISO(local, 1)).toBe('2026-12-16')
      expect(addDaysISO(local, -7)).toBe('2026-12-08')
    })
  })

  describe('invalid input', () => {
    it.each(['not-a-date', '', 'garbage'])('returns NaN-NaN-NaN for %j', (value) => {
      expect(addDaysISO(value, 1)).toBe('NaN-NaN-NaN')
    })
  })
})

describe('moveToDay', () => {
  it.each([
    ['a later day', new Date(2026, 2, 11, 18, 30), '2026-03-14', new Date(2026, 2, 14, 18, 30)],
    ['an earlier day', new Date(2026, 2, 11, 18, 30), '2026-03-01', new Date(2026, 2, 1, 18, 30)],
    ['a shorter month', new Date(2026, 0, 31, 9, 0), '2026-02-28', new Date(2026, 1, 28, 9, 0)],
    ['another year', new Date(2026, 11, 31, 23, 45), '2027-01-01', new Date(2027, 0, 1, 23, 45)],
    ['a day across a clock change', new Date(2026, 2, 1, 18, 0), '2026-07-01', new Date(2026, 6, 1, 18, 0)],
    ['a task due at midnight', new Date(2026, 2, 11), '2026-03-12', new Date(2026, 2, 12)],
  ])('keeps the local time when moving to %s', (_name, from, day, expected) => {
    expect(moveToDay(from.toISOString(), day)).toBe(expected.toISOString())
  })
})
