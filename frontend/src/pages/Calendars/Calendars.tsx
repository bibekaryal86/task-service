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
  Snackbar,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material'
import React, { useMemo, useState } from 'react'
import { type TaskInstanceDto, type TaskInstanceItemDtoClean, TaskInstanceStatusSchema } from 'task-service-common'

import { DayDrawer } from './DayDrawer'
import { ListView } from './ListView'
import { MonthGrid } from './MonthGrid'

import { useTaskInstanceActions } from '@/actions'
import { EnumSelect, StatusDot } from '@/components'
import { STATUS_META, STATUS_ORDER } from '@/constants'
import { useMembers } from '@/contexts'
import { ConfirmCompleteDialog } from '@/pages'
import { useReadTaskInstances } from '@/queries'
import type { Cursor, Toast } from '@/types'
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

const anchorDate = (item: TaskInstanceDto): Date => new Date(item.dueDate)

const groupByDay = (items: TaskInstanceDto[], year: number, month: number): Map<number, TaskInstanceDto[]> => {
  const byDay = new Map<number, TaskInstanceDto[]>()

  for (const item of items) {
    const d = anchorDate(item)
    if (d.getFullYear() !== year || d.getMonth() !== month) continue
    const list = byDay.get(d.getDate())
    if (list) list.push(item)
    else byDay.set(d.getDate(), [item])
  }

  for (const list of byDay.values()) list.sort((a, b) => +a.dueDate - +b.dueDate)
  return byDay
}

export const Calendars: React.FC = () => {
  const [view, setView] = useState<View>('calendar')
  const [cursor, setCursor] = useState<Cursor>(currentMonth)
  const [assignee, setAssignee] = useState('all')
  const [selected, setSelected] = useState<Date | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)
  const [confirm, setConfirm] = useState<TaskInstanceDto | null>(null)

  const params = useMemo(() => monthParams(cursor.year, cursor.month), [cursor.year, cursor.month])
  const { data, isFetching, error } = useReadTaskInstances(params)

  const { members, me, getMember } = useMembers()
  const actions = useTaskInstanceActions(setToast, me, (id) => getMember(id).member.name)

  const items = useMemo(() => data?.taskInstances ?? [], [data])

  const byDay = useMemo(
    () =>
      groupByDay(
        items.filter((i) => assignee === 'all' || i.assignedTo === assignee),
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

  // Without data, an empty month means only that nothing is known about it
  const loading = !data && !error
  const failed = !data && !!error

  const summaryText = () => {
    if (loading) return 'Loading…'
    if (monthSummary.total === 0) return 'Nothing scheduled this month'
    const overdue = monthSummary.overdue ? ` · ${monthSummary.overdue} overdue` : ''
    return `${monthSummary.done} of ${monthSummary.total} done${overdue}`
  }

  const goTo = (c: Cursor) => setCursor(c)

  const tick = (t: TaskInstanceDto) => {
    if (t.status === TaskInstanceStatusSchema.enum.completed) return actions.reopen(t)
    if (t.taskInstanceItems.every((i) => i.isCompleted)) return actions.complete(t, false)
    setConfirm(t)
  }

  return (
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

      {!failed && (
        <Typography variant='body2' color='text.secondary' sx={{ mb: 1 }}>
          {summaryText()}
        </Typography>
      )}

      <Box sx={{ height: 3, mb: 0.5 }}>{isFetching && <LinearProgress />}</Box>

      {error && (
        <Alert severity='error' sx={{ mb: 1.5 }}>
          Couldn’t load this month: {error.message}
        </Alert>
      )}

      {!failed && view === 'calendar' && (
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
      )}
      {data && view === 'list' && (
        <ListView
          cursor={cursor}
          byDay={byDay}
          todayMs={todayMs}
          nowMs={nowMs}
          onComplete={tick}
          skip={actions.skip}
          reopen={actions.reopen}
          reschedule={actions.reschedule}
          remind={actions.remind}
          assign={function (_taskInstance: TaskInstanceDto, _assignedTo: string): void {
            throw new Error('Function not implemented.')
          }}
          saveNotes={function (_taskInstance: TaskInstanceDto, _notes: string): void {
            throw new Error('Function not implemented.')
          }}
          onToggleItem={function (_taskInstance: TaskInstanceDto, _taskInstanceItem: TaskInstanceItemDtoClean): void {
            throw new Error('Function not implemented.')
          }}
        />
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
        onComplete={tick}
        skip={actions.skip}
        reopen={actions.reopen}
        reschedule={actions.reschedule}
        remind={actions.remind}
        assign={function (_taskInstance: TaskInstanceDto, _assignedTo: string): void {
          throw new Error('Function not implemented.')
        }}
        saveNotes={function (_taskInstance: TaskInstanceDto, _notes: string): void {
          throw new Error('Function not implemented.')
        }}
        onToggleItem={function (_taskInstance: TaskInstanceDto, _taskInstanceItem: TaskInstanceItemDtoClean): void {
          throw new Error('Function not implemented.')
        }}
      />

      <ConfirmCompleteDialog
        taskInstance={confirm}
        onCancel={() => setConfirm(null)}
        onConfirm={(t) => {
          setConfirm(null)
          actions.complete(t, true)
        }}
      />

      <Snackbar
        open={!!toast}
        autoHideDuration={5000}
        onClose={(_, reason) => reason !== 'clickaway' && setToast(null)}
        message={toast?.message}
        action={
          toast?.undo && (
            <Button
              size='small'
              onClick={() => {
                toast.undo?.()
                setToast(null)
              }}
            >
              Undo
            </Button>
          )
        }
      />
    </Container>
  )
}
