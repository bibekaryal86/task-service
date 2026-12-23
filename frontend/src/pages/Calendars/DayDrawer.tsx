import CheckBoxIcon from '@mui/icons-material/CheckBox'
import CheckBoxOutlineBlankIcon from '@mui/icons-material/CheckBoxOutlineBlank'
import CloseIcon from '@mui/icons-material/Close'
import { Drawer, IconButton, Paper, Stack, Typography } from '@mui/material'
import React from 'react'
import type { TaskInstanceDto } from 'task-service-common'

import { Heading, MemberAvatar, PriorityLabel, StatusDot } from '@/components'
import { STATUS_META, STATUS_ORDER } from '@/constants'
import { useMembers } from '@/contexts'
import { TaskInstanceActionBar } from '@/pages'
import type { TaskInstanceHandlers } from '@/types'
import { calendarSummarize, findMember, formatDate, formatDayTitle, statusOf } from '@/utils'

type ItemCardProps = TaskInstanceHandlers & { item: TaskInstanceDto; nowMs: number }

const ItemCard: React.FC<ItemCardProps> = ({ item, nowMs, ...handlers }) => {
  const status = statusOf(item, nowMs)
  const meta = STATUS_META[status]
  const doneItems = item.taskInstanceItems.filter((x) => x.isCompleted).length
  const { members } = useMembers()

  return (
    <Paper variant='outlined' sx={{ p: 1.25, mb: 0.75, borderRadius: 2 }}>
      <Stack direction='row' sx={{ alignItems: 'center' }} spacing={1}>
        <StatusDot color={meta.color} />
        <Typography
          sx={{
            flex: 1,
            fontWeight: 600,
            color: status === 'done' || status === 'skipped' ? 'text.secondary' : 'text.primary',
            textDecoration: status === 'done' ? 'line-through' : 'none',
          }}
        >
          {item.task?.title}
        </Typography>
        <Typography variant='body2' sx={{ color: meta.color, fontWeight: 600 }}>
          {meta.label}
        </Typography>
      </Stack>

      <Stack direction='row' sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1, mt: 0.75 }}>
        <StatusDot color={meta.color} />
        <MemberAvatar id={item.assignedTo} />
        <Typography variant='body2' color='text.secondary'>
          Due {formatDate(item.dueDate)}
        </Typography>
        <PriorityLabel priority={item.task?.priority ?? ''} />
      </Stack>

      {status === 'done' && item.completedAt && (
        <Typography variant='body2' sx={{ mt: 0.75 }}>
          Completed{item.completedBy ? ` by ${findMember(members, item.completedBy)?.name}` : ''} ·{' '}
          {formatDate(item.completedAt)}
        </Typography>
      )}

      {item.taskInstanceItems.length > 0 && (
        <Stack sx={{ mt: 0.75 }}>
          <Typography variant='caption' color='text.secondary'>
            Checklist {doneItems}/{item.taskInstanceItems.length}
          </Typography>
          {item.taskInstanceItems.map((x) => (
            <Stack key={x.id} direction='row' sx={{ alignItems: 'center' }} spacing={0.75}>
              {x.isCompleted ? (
                <CheckBoxIcon sx={{ fontSize: 16, color: 'success.main' }} />
              ) : (
                <CheckBoxOutlineBlankIcon sx={{ fontSize: 16, color: 'text.disabled' }} />
              )}
              <Typography variant='body2' color={x.isCompleted ? 'text.secondary' : 'text.primary'}>
                {x.title}
              </Typography>
            </Stack>
          ))}
        </Stack>
      )}

      {item.notes && (
        <Typography variant='body2' color='text.secondary' sx={{ mt: 0.75, fontStyle: 'italic' }}>
          {item.notes}
        </Typography>
      )}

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
    </Paper>
  )
}

type Props = TaskInstanceHandlers & {
  open: boolean
  date: Date | null
  items: TaskInstanceDto[]
  nowMs: number
  onClose: () => void
}

export const DayDrawer: React.FC<Props> = ({ open, date, items, nowMs, onClose, ...handlers }) => {
  const counts = calendarSummarize(items, nowMs)

  return (
    <Drawer
      anchor='right'
      open={open}
      onClose={onClose}
      slotProps={{ paper: { sx: { width: 'min(600px, 100%)', p: 2 } } }}
    >
      {date && (
        <>
          <Stack direction='row' sx={{ alignItems: 'center' }}>
            <Typography variant='h6' sx={{ flex: 1, fontWeight: 700 }}>
              {formatDayTitle(date)}
            </Typography>
            <IconButton onClick={onClose} aria-label='Close'>
              <CloseIcon />
            </IconButton>
          </Stack>

          {items.length > 0 && (
            <Stack direction='row' sx={{ gap: 1.75, my: 1.25, flexWrap: 'wrap' }}>
              {STATUS_ORDER.filter((s) => counts[s] > 0).map((s) => (
                <Stack key={s} direction='row' sx={{ alignItems: 'center' }} spacing={0.75}>
                  <StatusDot color={STATUS_META[s].color} />
                  <Typography variant='body2'>
                    {counts[s]} {STATUS_META[s].label.toLowerCase()}
                  </Typography>
                </Stack>
              ))}
            </Stack>
          )}

          {items.length === 0 ? (
            <Typography color='text.secondary' sx={{ mt: 2 }}>
              Nothing scheduled on this day.
            </Typography>
          ) : (
            items.map((item) => <ItemCard key={item.id} item={item} nowMs={nowMs} {...handlers} />)
          )}
        </>
      )}
    </Drawer>
  )
}
