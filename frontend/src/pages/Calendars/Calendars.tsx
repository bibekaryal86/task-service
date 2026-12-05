import CalendarMonthIcon from '@mui/icons-material/CalendarMonth'
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import ViewListIcon from '@mui/icons-material/ViewList'
import {
  Alert,
  Box,
  Button,
  Container,
  IconButton,
  LinearProgress,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material'
import React, { useMemo, useState } from 'react'
import { PAGE_DEFAULT_LIMIT, type TaskInstanceDto } from 'task-service-common'

import { DayDrawer } from './DayDrawer'
import { ListView } from './ListView'
import { MonthGrid } from './MonthGrid'

import { EnumSelect, StatusDot } from '@/components'
import { STATUS_META, STATUS_ORDER } from '@/constants'
import { makeMembersGetter, MembersContext, useCurrentUserId, useMembersList } from '@/contexts'
import { useReadTaskInstances } from '@/queries'
import type { CalendarItem, Cursor } from '@/types'
import {
  calendarSummarize,
  currentMonth,
  monthParams,
  monthTitle,
  type Option,
  shiftMonth,
  startOfDayMs,
} from '@/utils'

type View = 'calendar' | 'list'

const toCalendarItem = (ti: TaskInstanceDto): CalendarItem => ({
  id: ti.id,
  title: ti.task?.title ?? 'Untitled task',
  priority: (ti.task?.priority ?? 'low').toLowerCase(),
  assignee: ti.assignedTo,
  rawStatus: ti.status,
  due: new Date(ti.dueDate),
  completedAt: ti.completedAt ? new Date(ti.completedAt) : null,
  completedBy: ti.completedBy ?? null,
  notes: ti.notes ?? '',
  items: [...(ti.taskInstanceItems ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((x) => ({ id: x.id, title: x.title, done: x.isCompleted })),
})

const anchorDate = (item: CalendarItem): Date => item.due

const groupByDay = (items: CalendarItem[], year: number, month: number): Map<number, CalendarItem[]> => {
  const byDay = new Map<number, CalendarItem[]>()

  for (const item of items) {
    const d = anchorDate(item)
    if (d.getFullYear() !== year || d.getMonth() !== month) continue
    const list = byDay.get(d.getDate())
    if (list) list.push(item)
    else byDay.set(d.getDate(), [item])
  }

  for (const list of byDay.values()) list.sort((a, b) => +a.due - +b.due)
  return byDay
}

export const Calendars: React.FC = () => {
  const [view, setView] = useState<View>('calendar')
  const [cursor, setCursor] = useState<Cursor>(currentMonth)
  const [assignee, setAssignee] = useState('all')
  const [selected, setSelected] = useState<Date | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)

  const params = useMemo(() => monthParams(cursor.year, cursor.month), [cursor.year, cursor.month])
  const { data, isFetching, error } = useReadTaskInstances(params)

  const { data: members } = useMembersList()
  const me = useCurrentUserId()
  const membersCtx = useMemo(() => ({ me, members, get: makeMembersGetter(members) }), [me, members])

  const items = useMemo(() => (data?.taskInstances ?? []).map(toCalendarItem), [data])

  const byDay = useMemo(
    () =>
      groupByDay(
        items.filter((i) => assignee === 'all' || i.assignee === assignee),
        cursor.year,
        cursor.month,
      ),
    [items, assignee, cursor.year, cursor.month],
  )

  const assigneeOptions = useMemo<Option<string>[]>(
    () => [{ value: 'all', label: 'Everyone' }, ...members.map((m) => ({ value: m.member.id, label: m.member.name }))],
    [members],
  )

  const now = new Date()
  const nowMs = now.getTime()
  const todayMs = startOfDayMs(now)

  const monthSummary = calendarSummarize([...byDay.values()].flat(), nowMs)
  const selectedItems = selected ? (byDay.get(selected.getDate()) ?? []) : []

  const goTo = (c: Cursor) => setCursor(c)

  return (
    <MembersContext.Provider value={membersCtx}>
      <Container maxWidth={false} sx={{ maxWidth: 980, py: 2 }}>
        <Stack direction='row' sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1.5, mb: 1 }}>
          <Stack direction='row' spacing={0.5} sx={{ alignItems: 'center', flex: 1 }}>
            <IconButton onClick={() => goTo(shiftMonth(cursor, -1))} aria-label='Previous month'>
              <ChevronLeftIcon />
            </IconButton>
            <Typography
              variant='h5'
              component='h1'
              sx={{ fontWeight: 700, fontSize: 20, minWidth: 150, textAlign: 'center' }}
            >
              {monthTitle(cursor)}
            </Typography>
            <IconButton onClick={() => goTo(shiftMonth(cursor, 1))} aria-label='Next month'>
              <ChevronRightIcon />
            </IconButton>
            <Button size='small' color='inherit' variant='outlined' onClick={() => goTo(currentMonth())}>
              Today
            </Button>
          </Stack>

          <Stack direction='row' spacing={1.5} sx={{ alignItems: 'center' }}>
            <ToggleButtonGroup
              size='small'
              exclusive
              value={view}
              onChange={(_, v: View | null) => v && setView(v)}
              aria-label='View'
            >
              <ToggleButton value='calendar' sx={{ textTransform: 'none', px: 1.5, gap: 0.5 }}>
                <CalendarMonthIcon fontSize='small' /> Calendar
              </ToggleButton>
              <ToggleButton value='list' sx={{ textTransform: 'none', px: 1.5, gap: 0.5 }}>
                <ViewListIcon fontSize='small' /> List
              </ToggleButton>
            </ToggleButtonGroup>

            <EnumSelect
              label='Show'
              value={assignee}
              options={assigneeOptions}
              onChange={setAssignee}
              sx={{ minWidth: 160 }}
            />
          </Stack>
        </Stack>

        <Typography variant='body2' color='text.secondary' sx={{ mb: 1 }}>
          {monthSummary.total === 0
            ? 'Nothing scheduled this month'
            : `${monthSummary.done} of ${monthSummary.total} done` +
              (monthSummary.overdue ? ` · ${monthSummary.overdue} overdue` : '')}
        </Typography>

        <Box sx={{ height: 3, mb: 0.5 }}>{isFetching && <LinearProgress />}</Box>

        {error && (
          <Alert severity='error' sx={{ mb: 1.5 }}>
            Couldn’t load this month: {error.message}
          </Alert>
        )}

        {items.length >= PAGE_DEFAULT_LIMIT && (
          <Alert severity='info' sx={{ mb: 1.5 }}>
            Showing the first {PAGE_DEFAULT_LIMIT} tasks of this month. Some may be missing.
          </Alert>
        )}

        {view === 'calendar' ? (
          <MonthGrid
            cursor={cursor}
            byDay={byDay}
            todayMs={todayMs}
            nowMs={nowMs}
            onSelect={(date) => {
              setSelected(date)
              setDrawerOpen(true)
            }}
          />
        ) : (
          <ListView cursor={cursor} byDay={byDay} todayMs={todayMs} nowMs={nowMs} />
        )}

        <Stack direction='row' sx={{ gap: 2, mt: 1.5, flexWrap: 'wrap' }}>
          {STATUS_ORDER.map((s) => (
            <Stack key={s} direction='row' spacing={0.75} sx={{ alignItems: 'center' }}>
              <StatusDot color={STATUS_META[s].color} />
              <Typography variant='caption' color='text.secondary'>
                {STATUS_META[s].label}
              </Typography>
            </Stack>
          ))}
        </Stack>

        <DayDrawer
          open={drawerOpen}
          date={selected}
          items={selectedItems}
          nowMs={nowMs}
          onClose={() => setDrawerOpen(false)}
        />
      </Container>
    </MembersContext.Provider>
  )
}
