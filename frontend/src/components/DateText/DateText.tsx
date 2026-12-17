import { formatDate, parseApiDate } from '@/utils'

interface DateTextProps {
  value: string | null | undefined
  zone?: string
  includeTime?: boolean
}

export function DateText({ value, zone, includeTime = false }: DateTextProps) {
  const date = parseApiDate(value)
  if (!date) return <>—</>
  return (
    <time dateTime={date.toISOString()} title={`${date.toISOString()} (UTC)`}>
      {formatDate(value, zone, includeTime)}
    </time>
  )
}
