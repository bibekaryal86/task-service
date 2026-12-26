import { Box, Chip, Divider, Paper, Stack, Typography } from '@mui/material'
import React from 'react'
import type { TaskInstanceDto } from 'task-service-common'

import { CalendarItemsChecklist } from './CalendarItemsChecklist.tsx'

import { Heading, MemberAvatar, PriorityLabel, StatusDot } from '@/components'
import { STATUS_META, STATUS_ORDER, unknownMember } from '@/constants'
import { useMembers } from '@/contexts'
import { TaskInstanceActionBar } from '@/pages'
import type { Cursor, TaskInstanceHandlers } from '@/types'
import { calendarSummarize, findMember, formatDate, startOfDayMs, statusOf } from '@/utils'

const formatDayHeader = (d: Date): string =>
  d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })

type RowProps = TaskInstanceHandlers & { item: TaskInstanceDto; nowMs: number }

const ListRow: React.FC<RowProps> = ({ item, nowMs, ...handlers }) => {
  const status = statusOf(item, nowMs)
  const meta = STATUS_META[status]
  const muted = status === 'done' || status === 'skipped'
  const { members } = useMembers()

  const details: string[] = []
  if (status === 'done' && item.completedAt) {
    const by = item.completedBy ? ` by ${findMember(members, item.completedBy)?.name ?? unknownMember.name}` : ''
    details.push(`Completed${by} · ${formatDate(item.completedAt)}`)
  }
  if (item.notes) details.push(item.notes)

  return (
    <Box sx={{ px: 1.5, py: 1 }}>
      <Stack direction='row' sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1.25 }}>
        <StatusDot color={meta.color} />
        <Typography
          sx={{
            flex: 1,
            minWidth: 140,
            fontWeight: 600,
            color: muted ? 'text.secondary' : 'text.primary',
            textDecoration: status === 'done' ? 'line-through' : 'none',
          }}
        >
          {item.task?.title}
        </Typography>
        <MemberAvatar id={item.assignedTo} />
        <Typography variant='body2' color='text.secondary'>
          Due {formatDate(item.dueDate)}
        </Typography>
        <PriorityLabel priority={item.task?.priority ?? ''} />
        <Typography variant='body2' sx={{ color: meta.color, fontWeight: 600, minWidth: 56, textAlign: 'right' }}>
          {meta.label}
        </Typography>
      </Stack>

      {details.length > 0 && (
        <Typography variant='body2' color='text.secondary' sx={{ mt: 0.5, ml: 2 }}>
          {details.join('  ·  ')}
        </Typography>
      )}

      <CalendarItemsChecklist items={item.taskInstanceItems} />
      <Heading>Actions</Heading>
      <TaskInstanceActionBar
        key={item.id}
        taskInstance={item}
        onComplete={handlers.onComplete}
        skip={handlers.skip}
        reopen={handlers.reopen}
        reschedule={handlers.reschedule}
        remind={handlers.remind}
      />
    </Box>
  )
}

type SectionProps = TaskInstanceHandlers & {
  date: Date
  items: TaskInstanceDto[]
  isToday: boolean
  nowMs: number
}

const DaySection: React.FC<SectionProps> = ({ date, items, isToday, nowMs, ...handlers }) => {
  const counts = calendarSummarize(items, nowMs)

  return (
    <Paper variant='outlined' sx={{ borderRadius: 2, overflow: 'hidden' }}>
      <Stack
        direction='row'
        sx={{ gap: 1.5, px: 1.5, py: 0.75, bgcolor: 'action.hover', alignItems: 'center', flexWrap: 'wrap' }}
      >
        <Typography variant='subtitle2' component='h2' sx={{ fontWeight: 700 }}>
          {formatDayHeader(date)}
        </Typography>
        {isToday && <Chip size='small' color='primary' label='Today' sx={{ height: 20, fontSize: 11 }} />}

        <Box sx={{ flex: 1 }} />

        {STATUS_ORDER.filter((s) => counts[s] > 0).map((s) => (
          <Stack key={s} direction='row' spacing={0.5} sx={{ alignItems: 'center' }}>
            <StatusDot color={STATUS_META[s].color} size={7} />
            <Typography variant='caption' color='text.secondary'>
              {counts[s]} {STATUS_META[s].label.toLowerCase()}
            </Typography>
          </Stack>
        ))}
      </Stack>

      {items.map((item) => (
        <React.Fragment key={item.id}>
          <Divider />
          <ListRow item={item} nowMs={nowMs} {...handlers} />
        </React.Fragment>
      ))}
    </Paper>
  )
}

type Props = TaskInstanceHandlers & {
  cursor: Cursor
  byDay: Map<number, TaskInstanceDto[]>
  todayMs: number
  nowMs: number
}

export const ListView: React.FC<Props> = ({ cursor, byDay, todayMs, nowMs, ...handlers }) => {
  const days = [...byDay.keys()].sort((a, b) => a - b)

  if (days.length === 0) {
    return (
      <Typography color='text.secondary' sx={{ py: 3 }}>
        Nothing scheduled this month.
      </Typography>
    )
  }

  return (
    <Stack spacing={1.5}>
      {days.map((day) => {
        const date = new Date(cursor.year, cursor.month, day)
        return (
          <DaySection
            key={day}
            date={date}
            items={byDay.get(day) ?? []}
            isToday={startOfDayMs(date) === todayMs}
            nowMs={nowMs}
            {...handlers}
          />
        )
      })}
    </Stack>
  )
}
