import { Box, ButtonBase, Chip, Paper, Stack, Typography } from '@mui/material'
import React from 'react'
import type { TaskDto } from 'task-service-common'

import { MemberAvatar, PriorityLabel } from '@/components'
import { useMembers } from '@/contexts'
import { capitalizeFirstLetter, describeRecurrence, formatDate } from '@/utils'

type Props = {
  task: TaskDto
  onOpen: (id: string) => void
}

export const TaskRow: React.FC<Props> = ({ task, onOpen }) => {
  const assignee = useMembers().get(task.assignedTo).member

  return (
    <Paper variant='outlined' sx={{ mb: 0.75, borderRadius: 2, opacity: task.isActive ? 1 : 0.6 }}>
      <ButtonBase
        onClick={() => onOpen(task.id)}
        sx={{ display: 'block', width: '100%', textAlign: 'left', px: 1.5, py: 1.25, borderRadius: 2 }}
      >
        <Stack direction='row' sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1.25 }}>
          <Box sx={{ flex: 1, minWidth: 180 }}>
            <Typography sx={{ fontWeight: 600 }}>{task.title}</Typography>
            {task.description && (
              <Typography variant='body2' color='text.secondary' noWrap>
                {task.description}
              </Typography>
            )}
          </Box>

          <Chip size='small' variant='outlined' label={describeRecurrence(task.recurrence)} />

          <PriorityLabel priority={task.priority} />
          <Typography variant='body2' color='text.secondary'>
            {capitalizeFirstLetter(task.effort)} effort
          </Typography>

          <Stack direction='row' spacing={0.75} sx={{ alignItems: 'center' }}>
            <MemberAvatar id={task.assignedTo} />
            <Typography variant='body2' color='text.secondary'>
              {assignee.name}
            </Typography>
          </Stack>

          <Typography variant='body2' color='text.secondary'>
            {formatDate(task.startDate)}
            {task.endDate ? ` → ${capitalizeFirstLetter(formatDate(task.endDate))}` : ' →'}
          </Typography>

          {!task.isActive && <Chip size='small' label='Inactive' />}
        </Stack>

        {task.taskArea && task.taskArea.length > 0 && (
          <Stack direction='row' sx={{ flexWrap: 'wrap', gap: 0.5, mt: 0.75 }}>
            {task.taskArea.map((a) => (
              <Chip key={a} size='small' variant='outlined' label={a} sx={{ height: 20, fontSize: 11 }} />
            ))}
          </Stack>
        )}
      </ButtonBase>
    </Paper>
  )
}
