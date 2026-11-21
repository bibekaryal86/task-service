import { formatDate, formatDateTime, parseApiDate } from '@/utils'

interface DateTextProps {
  value: string | null | undefined
  zone?: string
  dateOnly?: boolean
}

export function DateText({ value, zone, dateOnly = false }: DateTextProps) {
  const date = parseApiDate(value)
  if (!date) return <>—</>
  return (
    <time dateTime={date.toISOString()} title={`${date.toISOString()} (UTC)`}>
      {dateOnly ? formatDate(value, zone) : formatDateTime(value, zone)}
    </time>
  )
}
