import { Box, ButtonBase, Stack, Typography } from '@mui/material'
import React, { useMemo } from 'react'
import type { TaskInstanceDto } from 'task-service-common'

import { StatusDot } from '@/components'
import { CALENDAR_WEEK_START, MAX_DOTS, MAX_TITLES, STATUS_META, WEEKDAYS } from '@/constants'
import type { Cursor, GridCell } from '@/types'
import { formatDayTitle, calendarSummarize, statusOf, startOfDayMs } from '@/utils'

type CellProps = {
  cell: GridCell
  items: TaskInstanceDto[]
  isToday: boolean
  nowMs: number
  onSelect: (date: Date) => void
}

const buildGrid = (year: number, month: number): GridCell[] => {
  const offset = (new Date(year, month, 1).getDay() - CALENDAR_WEEK_START + 7) % 7
  const days = new Date(year, month + 1, 0).getDate()
  const total = Math.ceil((offset + days) / 7) * 7

  return Array.from({ length: total }, (_, i) => {
    const date = new Date(year, month, 1 - offset + i)
    return { date, inMonth: date.getMonth() === month }
  })
}

const DayCell: React.FC<CellProps> = ({ cell, items, isToday, nowMs, onSelect }) => {
  const minHeight = { xs: 64, sm: 104 }

  if (!cell.inMonth) {
    return (
      <Box sx={{ minHeight, p: 0.75, bgcolor: 'action.hover' }}>
        <Typography variant='caption' color='text.disabled'>
          {cell.date.getDate()}
        </Typography>
      </Box>
    )
  }

  const counts = calendarSummarize(items, nowMs)

  return (
    <ButtonBase
      onClick={() => onSelect(cell.date)}
      aria-label={`${formatDayTitle(cell.date)}: ${counts.done} of ${counts.total} done`}
      sx={{
        minHeight,
        p: 0.75,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'stretch',
        justifyContent: 'flex-start',
        textAlign: 'left',
        bgcolor: 'background.paper',
        '&:hover': { bgcolor: 'action.hover' },
      }}
    >
      <Stack direction='row' sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <Box
          component='span'
          sx={{
            width: 24,
            height: 24,
            borderRadius: '50%',
            display: 'grid',
            placeItems: 'center',
            fontSize: 12,
            fontWeight: 700,
            bgcolor: isToday ? 'primary.main' : 'transparent',
            color: isToday ? 'primary.contrastText' : 'text.primary',
          }}
        >
          {cell.date.getDate()}
        </Box>
        {counts.total > 0 && (
          <Typography
            variant='caption'
            sx={{ fontWeight: 600, color: counts.done === counts.total ? 'success.main' : 'text.secondary' }}
          >
            {counts.done}/{counts.total}
          </Typography>
        )}
      </Stack>

      {/* wide screens: the first few task titles */}
      <Box sx={{ display: { xs: 'none', sm: 'block' }, mt: 0.5, width: '100%', minWidth: 0 }}>
        {items.slice(0, MAX_TITLES).map((item) => {
          const status = statusOf(item, nowMs)
          return (
            <Stack key={item.id} direction='row' spacing={0.75} sx={{ alignItems: 'center', minWidth: 0, py: 0.1 }}>
              <StatusDot color={STATUS_META[status].color} size={6} />
              <Typography
                variant='caption'
                noWrap
                sx={{
                  minWidth: 0,
                  color: status === 'done' || status === 'skipped' ? 'text.secondary' : 'text.primary',
                  textDecoration: status === 'done' ? 'line-through' : 'none',
                }}
              >
                {item.task?.title}
              </Typography>
            </Stack>
          )
        })}
        {items.length > MAX_TITLES && (
          <Typography variant='caption' color='text.secondary'>
            +{items.length - MAX_TITLES} more
          </Typography>
        )}
      </Box>

      {/* narrow screens: one dot per task */}
      <Stack direction='row' sx={{ flexWrap: 'wrap', display: { xs: 'flex', sm: 'none' }, gap: 0.5, mt: 0.75 }}>
        {items.slice(0, MAX_DOTS).map((item) => (
          <StatusDot key={item.id} color={STATUS_META[statusOf(item, nowMs)].color} />
        ))}
      </Stack>
    </ButtonBase>
  )
}

type Props = {
  cursor: Cursor
  byDay: Map<number, TaskInstanceDto[]>
  todayMs: number
  nowMs: number
  onSelect: (date: Date) => void
}

export const MonthGrid: React.FC<Props> = ({ cursor, byDay, todayMs, nowMs, onSelect }) => {
  const cells = useMemo(() => buildGrid(cursor.year, cursor.month), [cursor.year, cursor.month])

  return (
    <Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', mb: 0.5 }}>
        {WEEKDAYS.map((d) => (
          <Typography key={d} variant='caption' color='text.secondary' align='center' sx={{ fontWeight: 600 }}>
            {d}
          </Typography>
        ))}
      </Box>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
          gap: '1px',
          bgcolor: 'divider',
          border: 1,
          borderColor: 'divider',
          borderRadius: 2,
          overflow: 'hidden',
        }}
      >
        {cells.map((cell) => (
          <DayCell
            key={cell.date.getTime()}
            cell={cell}
            items={cell.inMonth ? (byDay.get(cell.date.getDate()) ?? []) : []}
            isToday={startOfDayMs(cell.date) === todayMs}
            nowMs={nowMs}
            onSelect={onSelect}
          />
        ))}
      </Box>
    </Box>
  )
}
