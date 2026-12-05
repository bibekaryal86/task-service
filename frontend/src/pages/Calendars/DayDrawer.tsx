import CheckBoxIcon from '@mui/icons-material/CheckBox'
import CheckBoxOutlineBlankIcon from '@mui/icons-material/CheckBoxOutlineBlank'
import CloseIcon from '@mui/icons-material/Close'
import { Drawer, IconButton, Paper, Stack, Typography } from '@mui/material'
import React from 'react'

import { MemberAvatar, PriorityLabel, StatusDot } from '@/components'
import { STATUS_META, STATUS_ORDER } from '@/constants'
import { useMembersList } from '@/contexts'
import type { CalendarItem } from '@/types'
import { calendarSummarize, findMember, formatDayTitle, formatTime, formatTimeDate, statusOf } from '@/utils'

type ItemCardProps = { item: CalendarItem; nowMs: number }

const ItemCard: React.FC<ItemCardProps> = ({ item, nowMs }) => {
  const status = statusOf(item, nowMs)
  const meta = STATUS_META[status]
  const doneItems = item.items.filter((x) => x.done).length
  const { data: members } = useMembersList()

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
          {item.title}
        </Typography>
        <Typography variant='body2' sx={{ color: meta.color, fontWeight: 600 }}>
          {meta.label}
        </Typography>
      </Stack>

      <Stack direction='row' sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1, mt: 0.75 }}>
        <StatusDot color={meta.color} />
        <MemberAvatar id={item.assignee} />
        <Typography variant='body2' color='text.secondary'>
          Due {formatTime(item.due)}
        </Typography>
        <PriorityLabel priority={item.priority} />
      </Stack>

      {status === 'done' && item.completedAt && (
        <Typography variant='body2' sx={{ mt: 0.75 }}>
          Completed{item.completedBy ? ` by ${findMember(members, item.completedBy)?.name}` : ''} ·{' '}
          {formatTimeDate(item.completedAt)}
        </Typography>
      )}

      {item.items.length > 0 && (
        <Stack sx={{ mt: 0.75 }}>
          <Typography variant='caption' color='text.secondary'>
            Checklist {doneItems}/{item.items.length}
          </Typography>
          {item.items.map((x) => (
            <Stack key={x.id} direction='row' sx={{ alignItems: 'center' }} spacing={0.75}>
              {x.done ? (
                <CheckBoxIcon sx={{ fontSize: 16, color: 'success.main' }} />
              ) : (
                <CheckBoxOutlineBlankIcon sx={{ fontSize: 16, color: 'text.disabled' }} />
              )}
              <Typography variant='body2' color={x.done ? 'text.secondary' : 'text.primary'}>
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
    </Paper>
  )
}

type Props = {
  open: boolean
  /** Kept after closing so the content doesn't vanish during the slide-out. */
  date: Date | null
  items: CalendarItem[]
  nowMs: number
  onClose: () => void
}

export const DayDrawer: React.FC<Props> = ({ open, date, items, nowMs, onClose }) => {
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
            items.map((item) => <ItemCard key={item.id} item={item} nowMs={nowMs} />)
          )}
        </>
      )}
    </Drawer>
  )
}
