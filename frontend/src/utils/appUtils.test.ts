import { PAGE_DEFAULT_LIMIT, PAGE_MAX_LIMIT, PAGE_MIN_DEFAULT, type TaskInstanceDto } from 'task-service-common'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  buildPaginationParams,
  buildTaskDetailParams,
  buildHomeTaskInstanceParams,
  buildTaskInstanceDetailParams,
  buildTaskListParams,
  calendarSummarize,
  capitalizeFirstLetter,
  checkNumber,
  currentMonth,
  dayBounds,
  describeRecurrence,
  findMember,
  getDate,
  getNumber,
  inputToSendTime,
  isoToLocalInput,
  issuesToErrors,
  isSameReminder,
  leadTimeLabel,
  localInputToIso,
  monthParams,
  monthTitle,
  parseDays,
  reminderLabel,
  sendTimeToInput,
  shiftMonth,
  startOfDayMs,
  statusOf,
  todayKey,
  toLocalInput,
  usesSendTime,
} from './appUtils.ts'

import type { MemberDtoWithColor } from '@/types'

// Dates are built with the local-time constructor, so these tests pass in any machine timezone.
const local = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m, d, h, min)
const ymd = (d: Date) => [d.getFullYear(), d.getMonth(), d.getDate()]

describe('numbers', () => {
  describe('getNumber', () => {
    it.each([
      [5, 5],
      ['5', 5],
      ['5.5', 5.5],
      ['  7 ', 7],
      [-3, -3],
    ])('converts %j to %j', (input, expected) => {
      expect(getNumber(input)).toBe(expected)
    })

    it.each([[null], [undefined], [''], [0], ['0'], ['abc'], [NaN]])('returns 0 for %j', (input) => {
      expect(getNumber(input)).toBe(0)
    })
  })

  describe('checkNumber', () => {
    it.each([[1], ['2'], ['0.5']])('is true for positive value %j', (input) => {
      expect(checkNumber(input)).toBe(true)
    })

    it.each([[0], [-1], ['-1'], ['abc'], [''], [null], [undefined]])('is false for %j', (input) => {
      expect(checkNumber(input)).toBe(false)
    })
  })
})

describe('capitalizeFirstLetter', () => {
  it.each([
    ['hello', 'Hello'],
    ['Hello', 'Hello'],
    ['a', 'A'],
    ['hello world', 'Hello world'],
    ['', ''],
  ])('%j -> %j', (input, expected) => {
    expect(capitalizeFirstLetter(input)).toBe(expected)
  })
})

describe('findMember', () => {
  const alice = { member: { id: 'a1', name: 'Alice' }, color: 'red' } as unknown as MemberDtoWithColor
  const bob = { member: { id: 'b2', name: 'Bob' }, color: 'blue' } as unknown as MemberDtoWithColor

  it('returns the member (without the color wrapper) when found', () => {
    expect(findMember([alice, bob], 'b2')).toBe(bob.member)
  })

  it('returns null when no member matches', () => {
    expect(findMember([alice, bob], 'zzz')).toBeNull()
  })

  it('returns null for an empty list', () => {
    expect(findMember([], 'a1')).toBeNull()
  })
})

describe('time-dependent helpers', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(local(2026, 0, 14, 15, 30)) // Wed 14 Jan 2026, 15:30 local
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  describe('getDate', () => {
    it('parses a provided value', () => {
      expect(getDate('2026-03-05T12:00:00Z').toISOString()).toBe('2026-03-05T12:00:00.000Z')
    })

    it.each([null, undefined, ''])('falls back to now for %j', (value) => {
      expect(getDate(value).getTime()).toBe(Date.now())
    })
  })

  describe('todayKey', () => {
    it('is local midnight of the current day', () => {
      expect(todayKey()).toBe(local(2026, 0, 14).getTime())
    })
  })

  describe('currentMonth', () => {
    it('returns the current year and zero-based month', () => {
      expect(currentMonth()).toEqual({ year: 2026, month: 0 })
    })
  })
})

describe('startOfDayMs', () => {
  it('strips the time portion', () => {
    expect(startOfDayMs(local(2026, 5, 20, 23, 59))).toBe(local(2026, 5, 20).getTime())
  })
})

describe('dayBounds', () => {
  it('computes tomorrow, the +8 day end, and the Monday-based week for a midweek day', () => {
    const b = dayBounds(local(2026, 0, 14).getTime()) // Wednesday
    expect(ymd(b.today)).toEqual([2026, 0, 14])
    expect(ymd(b.tomorrow)).toEqual([2026, 0, 15])
    expect(ymd(b.nextEnd)).toEqual([2026, 0, 22])
    expect(ymd(b.weekStart)).toEqual([2026, 0, 12]) // Monday
    expect(ymd(b.weekEnd)).toEqual([2026, 0, 19]) // following Monday
  })

  it('treats Monday as the start of its own week', () => {
    const b = dayBounds(local(2026, 0, 12).getTime())
    expect(ymd(b.weekStart)).toEqual([2026, 0, 12])
  })

  it('treats Sunday as the last day of the week that started the previous Monday', () => {
    const b = dayBounds(local(2026, 0, 18).getTime()) // Sunday
    expect(ymd(b.weekStart)).toEqual([2026, 0, 12])
    expect(ymd(b.weekEnd)).toEqual([2026, 0, 19])
  })

  it('rolls over month and year boundaries', () => {
    expect(ymd(dayBounds(local(2026, 0, 31).getTime()).nextEnd)).toEqual([2026, 1, 8])
    expect(ymd(dayBounds(local(2026, 11, 29).getTime()).nextEnd)).toEqual([2027, 0, 6])
  })

  it('returns calendar-day arithmetic across a DST change', () => {
    // US spring-forward is 8 Mar 2026; adding days must land on midnight, not 23:00 or 01:00.
    const b = dayBounds(local(2026, 2, 7).getTime())
    expect(b.tomorrow.getHours()).toBe(0)
    expect(ymd(b.nextEnd)).toEqual([2026, 2, 15])
    expect(b.nextEnd.getHours()).toBe(0)
  })
})

describe('month navigation', () => {
  describe('shiftMonth', () => {
    it.each([
      [{ year: 2026, month: 5 }, 0, { year: 2026, month: 5 }],
      [{ year: 2026, month: 5 }, 1, { year: 2026, month: 6 }],
      [{ year: 2026, month: 11 }, 1, { year: 2027, month: 0 }],
      [{ year: 2026, month: 0 }, -1, { year: 2025, month: 11 }],
      [{ year: 2026, month: 10 }, 14, { year: 2028, month: 0 }],
      [{ year: 2026, month: 2 }, -14, { year: 2025, month: 0 }],
    ])('%j shifted by %i -> %j', (cursor, delta, expected) => {
      expect(shiftMonth(cursor, delta)).toEqual(expected)
    })
  })

  describe('monthTitle', () => {
    it('formats as "Month YYYY"', () => {
      expect(monthTitle({ year: 2026, month: 0 })).toBe('January 2026')
      expect(monthTitle({ year: 2026, month: 11 })).toBe('December 2026')
    })
  })

  describe('monthParams', () => {
    it('spans from the first of the month to the first of the next, with max page size', () => {
      const p = monthParams(2026, 2)
      expect(ymd(new Date(p.dueFrom!))).toEqual([2026, 2, 1])
      expect(ymd(new Date(p.dueTo!))).toEqual([2026, 3, 1])
      expect(p.limit).toBe(PAGE_MAX_LIMIT)
      expect(p.page).toBe(PAGE_MIN_DEFAULT)
    })

    it('rolls December over into January of the next year', () => {
      const p = monthParams(2026, 11)
      expect(ymd(new Date(p.dueTo!))).toEqual([2027, 0, 1])
    })
  })
})

describe('datetime-local input conversion', () => {
  describe('toLocalInput', () => {
    it('zero-pads every component', () => {
      expect(toLocalInput(local(2026, 2, 5, 7, 4))).toBe('2026-03-05T07:04')
    })
  })

  describe('isoToLocalInput', () => {
    it.each([null, undefined, ''])('returns an empty string for %j', (iso) => {
      expect(isoToLocalInput(iso)).toBe('')
    })
  })

  describe('localInputToIso', () => {
    it('returns undefined for an empty input', () => {
      expect(localInputToIso('')).toBeUndefined()
    })

    it('treats the input as local time', () => {
      expect(localInputToIso('2026-03-05T07:04')).toBe(local(2026, 2, 5, 7, 4).toISOString())
    })
  })

  it('round-trips between input value and ISO string', () => {
    const input = '2026-03-05T07:04'
    expect(isoToLocalInput(localInputToIso(input))).toBe(input)
  })
})

describe('send time conversion', () => {
  it('sendTimeToInput trims seconds', () => {
    expect(sendTimeToInput('09:30:00')).toBe('09:30')
    expect(sendTimeToInput('09:30')).toBe('09:30')
  })

  it('inputToSendTime appends seconds to HH:mm only', () => {
    expect(inputToSendTime('09:30')).toBe('09:30:00')
    expect(inputToSendTime('09:30:15')).toBe('09:30:15')
  })
})

describe('reminders', () => {
  it.each([
    ['00:00:00', false, 'At due time'],
    ['00:15:00', false, '15 minutes before'],
    ['12:00:00', false, '12 hours before'],
    ['1 day', true, '1 day before · 08:00'],
    ['30 days', true, '30 days before · 08:00'],
  ])('%s: the send time matters: %s, label: %s', (leadTime, matters, label) => {
    expect(usesSendTime(leadTime)).toBe(matters)
    expect(reminderLabel({ leadTime, sendTime: '08:00:00' })).toBe(label)
  })

  it.each([
    ['1 day', '1 day', '08:00:00', true],
    ['1 day', '1 day', '09:00:00', false],
    ['1 day', '2 days', '08:00:00', false],
    ['01:00:00', '01:00:00', '09:00:00', true], // both go out an hour before the due time
    ['01:00:00', '02:00:00', '08:00:00', false],
  ])('%s at 08:00 and %s at %s are the same: %s', (first, second, sendTime, same) => {
    expect(isSameReminder({ leadTime: first, sendTime: '08:00:00' }, { leadTime: second, sendTime })).toBe(same)
  })
})

describe('leadTimeLabel', () => {
  // Inputs are Postgres-style intervals, as accepted by LEAD_TIME_REGEX: "2 days", "1 day 02:30:00", "00:00:00".

  it.each([['0 days'], ['00:00:00'], ['0 days 00:00:00']])('returns "At due time" for the zero value %j', (input) => {
    expect(leadTimeLabel(input)).toBe('At due time')
  })

  describe('singular and plural units', () => {
    it.each([
      ['1 day', '1 day before'],
      ['2 days', '2 days before'],
      ['10 days', '10 days before'],
      ['01:00:00', '1 hour before'],
      ['02:00:00', '2 hours before'],
      ['00:01:00', '1 minute before'],
      ['00:15:00', '15 minutes before'],
      ['00:00:01', '1 second before'],
      ['00:00:45', '45 seconds before'],
    ])('%j -> %j', (input, expected) => {
      expect(leadTimeLabel(input)).toBe(expected)
    })

    it('uses the singular for "1 days", whatever the input grammar', () => {
      expect(leadTimeLabel('1 days')).toBe('1 day before')
    })
  })

  describe('combining units', () => {
    it.each([
      ['1 day 02:30:00', '1 day 2 hours 30 minutes before'],
      ['3 days 04:05:06', '3 days 4 hours 5 minutes 6 seconds before'],
      ['1 day 00:00:01', '1 day 1 second before'], // zero units are skipped
      ['2 days 00:30:00', '2 days 30 minutes before'],
      ['0 days 02:00:00', '2 hours before'],
    ])('%j -> %j', (input, expected) => {
      expect(leadTimeLabel(input)).toBe(expected)
    })
  })

  describe('normalization', () => {
    it.each([
      ['25:00:00', '1 day 1 hour before'],
      ['0 days 48:00:00', '2 days before'],
      ['00:90:00', '1 hour 30 minutes before'],
      ['00:00:90', '1 minute 30 seconds before'],
    ])('rolls overflowing units up: %j -> %j', (input, expected) => {
      expect(leadTimeLabel(input)).toBe(expected)
    })
  })

  describe('input tolerance', () => {
    it.each([
      ['2 DAYS', '2 days before'],
      ['1 Day', '1 day before'],
      ['2days', '2 days before'],
      ['  2 days  ', '2 days before'],
      ['  1 day 02:30:00 ', '1 day 2 hours 30 minutes before'],
    ])('%j -> %j', (input, expected) => {
      expect(leadTimeLabel(input)).toBe(expected)
    })
  })

  describe('unrecognized input', () => {
    it.each([['garbage'], ['1 week'], ['1:2:3'], ['2 days later'], ['-1 day'], [' garbage ']])(
      'returns %j unchanged',
      (input) => {
        expect(leadTimeLabel(input)).toBe(input)
      },
    )

    // The pattern also matches an empty string, but with neither days nor a time part there is nothing to describe.
    it.each([[''], ['   ']])('returns %j unchanged when it holds neither days nor a time', (input) => {
      expect(leadTimeLabel(input)).toBe(input)
    })
  })
})

describe('query param builders', () => {
  describe('buildPaginationParams', () => {
    it('uses the default page and limit', () => {
      expect(buildPaginationParams()).toEqual({ page: PAGE_MIN_DEFAULT, limit: PAGE_DEFAULT_LIMIT })
    })

    it('uses provided values', () => {
      expect(buildPaginationParams(3, 50)).toEqual({ page: 3, limit: 50 })
    })
  })

  describe('buildTaskListParams', () => {
    it('defaults to pagination only, leaving every filter undefined', () => {
      const p = buildTaskListParams()
      expect(p).toEqual({ page: PAGE_MIN_DEFAULT, limit: PAGE_DEFAULT_LIMIT })
      expect(p.assignedTo).toBeUndefined()
      expect(p.active).toBeUndefined()
      expect(p.recurrence).toBeUndefined()
      expect(p.title).toBeUndefined()
      expect(p.taskArea).toBeUndefined()
    })

    it('passes every provided filter through', () => {
      expect(
        buildTaskListParams(2, 10, 'u1', 'active' as never, 'weekly' as never, 'Bins', ['kitchen', 'garden']),
      ).toEqual({
        page: 2,
        limit: 10,
        assignedTo: 'u1',
        active: 'active',
        recurrence: 'weekly',
        title: 'Bins',
        taskArea: ['kitchen', 'garden'],
      })
    })

    it('converts null filters to undefined so they are dropped from the query', () => {
      const p = buildTaskListParams(1, 10, null, null, null, null, null)
      expect(Object.values(p).filter((v) => v === null)).toHaveLength(0)
    })

    it('keeps an empty-string title rather than dropping it', () => {
      expect(buildTaskListParams(1, 10, null, null, null, '').title).toBe('')
    })
  })

  describe('buildTaskDetailParams', () => {
    it('includes all relations and uses default history paging', () => {
      expect(buildTaskDetailParams()).toEqual({
        includeItems: true,
        includeInstances: true,
        includeConfigs: true,
        includeHistory: true,
        historyPage: PAGE_MIN_DEFAULT,
        historyLimit: PAGE_DEFAULT_LIMIT,
      })
    })

    it('uses provided history paging', () => {
      expect(buildTaskDetailParams(4, 5)).toMatchObject({ historyPage: 4, historyLimit: 5 })
    })
  })

  describe('buildHomeTaskInstanceParams', () => {
    const page = { page: PAGE_MIN_DEFAULT, limit: PAGE_MAX_LIMIT }

    it('covers open tasks to the end of the 8-day window, and those completed in the Monday-based week', () => {
      expect(buildHomeTaskInstanceParams(local(2026, 0, 14).getTime())).toEqual({
        open: { ...page, status: 'pending', dueTo: local(2026, 0, 22).toISOString() },
        done: {
          ...page,
          status: 'completed',
          dueFrom: local(2026, 0, 12).toISOString(),
          dueTo: local(2026, 0, 19).toISOString(),
        },
      })
    })
  })

  describe('buildTaskInstanceDetailParams', () => {
    it('includes items, history and previous instances with default paging', () => {
      expect(buildTaskInstanceDetailParams()).toEqual({
        includeItems: true,
        includeHistory: true,
        includePrevInstances: true,
        historyPage: PAGE_MIN_DEFAULT,
        historyLimit: PAGE_DEFAULT_LIMIT,
      })
    })
  })
})

describe('issuesToErrors', () => {
  const issue = (path: PropertyKey[], message: string) => ({ path, message })

  it('returns an empty object for no issues', () => {
    expect(issuesToErrors([])).toEqual({})
  })

  it.each([
    [['title'], 'too short', 'title', 'Title is required'],
    [['items', 0, 'title'], 'too short', 'items.0.title', 'Item title is required'],
    [['items', 12, 'title'], 'too short', 'items.12.title', 'Item title is required'],
    [['startDate'], 'Invalid', 'startDate', 'Start date is required'],
    [['assignedTo'], 'Invalid', 'assignedTo', 'Select an assignee'],
    [['recurrence'], 'Invalid', 'recurrence', 'Valid recurrence is required'],
  ])('replaces the message for %j with a friendly one', (path, message, key, expected) => {
    expect(issuesToErrors([issue(path, message)])).toEqual({ [key]: expected })
  })

  it('keeps the original message for other fields', () => {
    expect(issuesToErrors([issue(['description'], 'Too long')])).toEqual({ description: 'Too long' })
  })

  it('joins nested paths with dots, including symbols and numbers', () => {
    expect(issuesToErrors([issue(['notificationConfigs', 2, 'sendTime'], 'Bad time')])).toEqual({
      'notificationConfigs.2.sendTime': 'Bad time',
    })
  })

  it('keeps only the first error per key', () => {
    expect(issuesToErrors([issue(['description'], 'first'), issue(['description'], 'second')])).toEqual({
      description: 'first',
    })
  })

  it('maps path-less endDate issues to the endDate field', () => {
    expect(issuesToErrors([issue([], 'endDate must be after startDate')])).toEqual({
      endDate: 'endDate must be after startDate',
    })
  })

  it('maps path-less duplicate-notification issues to notificationConfigs', () => {
    expect(issuesToErrors([issue([], 'Duplicate notification config')])).toEqual({
      notificationConfigs: 'Duplicate notification config',
    })
  })

  it('maps other path-less issues to _form', () => {
    expect(issuesToErrors([issue([], 'Something is wrong')])).toEqual({ _form: 'Something is wrong' })
  })

  it('collects errors for several fields at once', () => {
    expect(issuesToErrors([issue(['title'], 'x'), issue(['startDate'], 'y'), issue([], 'z')])).toEqual({
      title: 'Title is required',
      startDate: 'Start date is required',
      _form: 'z',
    })
  })
})

describe('recurrence', () => {
  describe('parseDays', () => {
    it.each([
      ['7', 7],
      [' 3 ', 3],
      ['0', 0],
      ['1.5', 1.5],
    ])('parses %j as %j', (input, expected) => {
      expect(parseDays(input)).toBe(expected)
    })

    it.each([[''], ['   '], ['abc']])('returns NaN for %j', (input) => {
      expect(parseDays(input)).toBeNaN()
    })
  })

  describe('describeRecurrence', () => {
    it.each([
      [0, 'Once'],
      [1, 'Daily'],
      [7, 'Weekly'],
      [3, 'Every 3 days'],
      [14, 'Every 14 days'],
      ['0', 'Once'],
      ['1', 'Daily'],
      ['7', 'Weekly'],
      ['30', 'Every 30 days'],
    ])('%j -> %j', (input, expected) => {
      expect(describeRecurrence(input)).toBe(expected)
    })

    it.each([[''], ['  '], ['abc'], [NaN], [Infinity]])('returns an empty string for %j', (input) => {
      expect(describeRecurrence(input)).toBe('')
    })
  })
})

describe('calendar status', () => {
  const NOW = local(2026, 0, 14, 12, 0).getTime()
  const item = (rawStatus: string, due: Date) => ({ status: rawStatus, dueDate: due }) as unknown as TaskInstanceDto

  describe('statusOf', () => {
    it('is "done" for completed items, even when overdue', () => {
      expect(statusOf(item('completed', local(2026, 0, 1)), NOW)).toBe('done')
    })

    it('is "skipped" for skipped items, even when overdue', () => {
      expect(statusOf(item('skipped', local(2026, 0, 1)), NOW)).toBe('skipped')
    })

    it('is "overdue" for open items due before today', () => {
      expect(statusOf(item('pending', local(2026, 0, 13, 23, 59)), NOW)).toBe('overdue')
    })

    it('is "pending" for open items due earlier today', () => {
      expect(statusOf(item('pending', local(2026, 0, 14, 0, 0)), NOW)).toBe('pending')
    })

    it('is "pending" for open items due after now', () => {
      expect(statusOf(item('pending', local(2026, 0, 15)), NOW)).toBe('pending')
    })

    it('is "pending" when due exactly now', () => {
      expect(statusOf(item('pending', new Date(NOW)), NOW)).toBe('pending')
    })
  })

  describe('calendarSummarize', () => {
    it('returns all zeros for an empty list', () => {
      expect(calendarSummarize([], NOW)).toEqual({ done: 0, overdue: 0, pending: 0, skipped: 0, total: 0 })
    })

    it('counts each status and the total', () => {
      const items = [
        item('completed', local(2026, 0, 1)),
        item('completed', local(2026, 0, 20)),
        item('skipped', local(2026, 0, 2)),
        item('pending', local(2026, 0, 3)), // overdue
        item('pending', local(2026, 0, 4)), // overdue
        item('pending', local(2026, 0, 30)), // pending
      ]
      expect(calendarSummarize(items, NOW)).toEqual({ done: 2, overdue: 2, pending: 1, skipped: 1, total: 6 })
    })
  })
})
