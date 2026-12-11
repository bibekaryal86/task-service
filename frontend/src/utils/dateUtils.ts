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

export function formatDate(value: Date | string | null | undefined, zone?: Zone, includeTime = true): string {
  if (value instanceof Date) {
    const p = partsOf(value, zone)
    const date = `${p.year}-${p.month}-${p.day}`
    return includeTime ? `${date} ${p.hour}:${p.minute}` : date
  }
  if (value && DATE_ONLY.test(value)) return value
  const date = parseApiDate(value)
  if (!date) return EMPTY
  const p = partsOf(date, zone)
  return `${p.year}-${p.month}-${p.day}`
}

export function formatDateTime(value: string | null | undefined, zone?: Zone, dateOnly = false): string {
  const date = parseApiDate(value)
  if (!date) return EMPTY

  const p = partsOf(date, zone)

  if (dateOnly) return `${p.year}-${p.month}-${p.day}`

  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`
}

export const formatTime = (d: Date): string =>
  d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false })

export const formatTimeDate = (d: Date): string =>
  d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })

export const formatDayTitle = (d: Date): string =>
  d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
