type Zone = string | undefined

const formatters = new Map<string, Intl.DateTimeFormat>()
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/
const EMPTY = '—'

function formatterFor(zone: Zone): Intl.DateTimeFormat {
  const key = zone ?? 'local'
  let f = formatters.get(key)
  if (!f) {
    try {
      f = new Intl.DateTimeFormat('en-US', {
        timeZone: zone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
      })
    } catch {
      f = formatterFor(undefined)
    }
    formatters.set(key, f)
  }
  return f
}

function partsOf(date: Date, zone: Zone) {
  const out: Record<string, string> = {}
  for (const p of formatterFor(zone).formatToParts(date)) if (p.type !== 'literal') out[p.type] = p.value
  return out as Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'second', string>
}

export function parseApiDate(value: string | null | undefined): Date | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

export function formatDate(
  value: Date | string | null | undefined,
  zone: Zone = undefined,
  includeTime = false,
  includeSeconds = false,
): string {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return EMPTY

    const p = partsOf(value, zone)
    const date = `${p.year}-${p.month}-${p.day}`

    if (!includeTime) return date

    const time = `${p.hour}:${p.minute}`
    return includeSeconds ? `${date} ${time}:${p.second}` : `${date} ${time}`
  }

  if (value && DATE_ONLY.test(value)) return value

  const date = parseApiDate(value)
  if (!date || Number.isNaN(date.getTime())) return EMPTY

  const p = partsOf(date, zone)
  const formattedDate = `${p.year}-${p.month}-${p.day}`

  if (!includeTime) return formattedDate

  const time = `${p.hour}:${p.minute}`
  return includeSeconds ? `${formattedDate} ${time}:${p.second}` : `${formattedDate} ${time}`
}

export const formatDayTitle = (d: Date): string =>
  d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })

export const toISODate = (d: Date) => {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export const addDaysISO = (iso: string, days: number) => {
  const d = new Date(`${iso}T12:00:00`)
  d.setDate(d.getDate() + days)
  return toISODate(d)
}

export const toIsoDate = (dateValue: string | undefined) => {
  if (!dateValue) return undefined
  const date = DATE_ONLY.test(dateValue) ? new Date(`${dateValue}T00:00:00`) : new Date(dateValue)
  return date.toISOString()
}

/** Moves a date-time to another day (`YYYY-MM-DD`), keeping its local time of day. */
export const moveToDay = (dateTime: string, day: string) => {
  const [year, month, date] = day.split('-').map(Number)
  const moved = new Date(dateTime)
  moved.setFullYear(year, month - 1, date)
  return moved.toISOString()
}
