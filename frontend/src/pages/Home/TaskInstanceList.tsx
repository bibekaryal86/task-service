import ChecklistIcon from '@mui/icons-material/Checklist'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import CircleOutlinedIcon from '@mui/icons-material/CircleOutlined'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import MoreHorizIcon from '@mui/icons-material/MoreHoriz'
import WarningAmberIcon from '@mui/icons-material/WarningAmber'
import { Box, Button, Checkbox, Collapse, IconButton, Link, Paper, Stack, Typography } from '@mui/material'
import React from 'react'
import {
  permissions,
  type TaskInstanceDto,
  type TaskInstanceItemDtoClean,
  TaskInstanceStatusSchema,
} from 'task-service-common'

import { MemberAvatar, PriorityLabel, TaskCheckList } from '@/components'
import { useMembers } from '@/contexts'
import { formatDate, getDate, useHasPermission } from '@/utils'

type GroupProps = {
  id: string
  label: string
  count: number
  folded: boolean
  empty: string
  onFold: () => void
  children: React.ReactNode
}

export const TaskInstanceGroup: React.FC<GroupProps> = ({ id, label, count, folded, empty, onFold, children }) => (
  <Box>
    <Typography
      id={id}
      variant='subtitle2'
      component='h2'
      onClick={onFold}
      sx={{ mt: 2.25, mb: 0.75, cursor: 'pointer', display: 'flex', alignItems: 'center', userSelect: 'none' }}
    >
      {folded ? <ChevronRightIcon fontSize='small' /> : <ExpandMoreIcon fontSize='small' />}
      &nbsp;{label}&nbsp;
      <Typography component='span' variant='subtitle2' sx={{ color: 'text.secondary', fontWeight: 400 }}>
        ({count})
      </Typography>
    </Typography>
    {!folded &&
      (count ? (
        children
      ) : (
        <Typography color='text.secondary' sx={{ px: 0.25, py: 1 }}>
          {empty}
        </Typography>
      ))}
  </Box>
)

type RowProps = {
  taskInstance: TaskInstanceDto
  expanded: boolean
  onTick: (taskInstance: TaskInstanceDto) => void
  onToggleExpand: (id: string) => void
  onOpen: (id: string) => void
  onTakeOver: (taskInstance: TaskInstanceDto) => void
  onMenu: (taskInstance: TaskInstanceDto, anchor: HTMLElement) => void
  onToggleItem: (taskInstance: TaskInstanceDto, taskInstanceItem: TaskInstanceItemDtoClean) => void
}

export const TaskInstanceRow: React.FC<RowProps> = ({
  taskInstance,
  expanded,
  onTick,
  onToggleExpand,
  onOpen,
  onTakeOver,
  onMenu,
  onToggleItem,
}) => {
  const { me, get } = useMembers()
  const done = taskInstance.status === TaskInstanceStatusSchema.enum.completed
  const late =
    taskInstance.status === TaskInstanceStatusSchema.enum.pending && getDate(taskInstance.dueDate) < new Date()
  const doneItems = taskInstance.taskInstanceItems.filter((x) => x.isCompleted).length

  const canComplete = useHasPermission(permissions.taskInstances.complete)
  const canUpdate = useHasPermission(permissions.taskInstances.update)

  return (
    <Paper variant='outlined' sx={{ mb: 0.75, px: 1.25, py: 1, borderRadius: 2 }}>
      <Stack direction='row' sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
        {canComplete ? (
          <Checkbox size='small' sx={{ p: 0.5 }} checked={done} onChange={() => onTick(taskInstance)} />
        ) : (
          <CircleOutlinedIcon sx={{ fontSize: 18, m: 0.5, color: 'divider' }} />
        )}

        {taskInstance.taskInstanceItems.length > 0 && (
          <IconButton size='small' onClick={() => onToggleExpand(taskInstance.id)} aria-label='Toggle checklist'>
            {expanded ? <ExpandMoreIcon fontSize='small' /> : <ChevronRightIcon fontSize='small' />}
          </IconButton>
        )}

        <Link
          component='button'
          type='button'
          underline='none'
          onClick={() => onOpen(taskInstance.id)}
          sx={{
            flex: 1,
            minWidth: 130,
            textAlign: 'left',
            fontWeight: 600,
            fontSize: 'inherit',
            color: done ? 'text.secondary' : 'text.primary',
            textDecoration: done ? 'line-through' : 'none',
            '&:hover': { color: 'primary.main' },
          }}
        >
          {taskInstance.task?.title}
        </Link>

        <MemberAvatar id={taskInstance.assignedTo} />
        <Typography variant='body2' color='text.secondary'>
          {get(taskInstance.assignedTo).member.name}
        </Typography>

        <Stack
          direction='row'
          sx={{
            alignItems: 'center',
            gap: 0.5,
            color: late ? 'error.main' : 'text.secondary',
            fontWeight: late ? 600 : 400,
          }}
        >
          {late && <WarningAmberIcon sx={{ fontSize: 16 }} />}
          <Typography variant='body2' sx={{ color: 'inherit', fontWeight: 'inherit' }}>
            {formatDate(taskInstance.dueDate)}
          </Typography>
        </Stack>

        <PriorityLabel priority={taskInstance.task?.priority ?? ''} />

        {taskInstance.taskInstanceItems.length > 0 && (
          <Stack direction='row' sx={{ alignItems: 'center', gap: 0.5, color: 'text.secondary' }}>
            <ChecklistIcon sx={{ fontSize: 16 }} />
            <Typography variant='body2' color='inherit'>
              {doneItems}/{taskInstance.taskInstanceItems.length}
            </Typography>
          </Stack>
        )}

        {canUpdate && me && taskInstance.assignedTo !== me && taskInstance.status === 'pending' && (
          <Button size='small' variant='outlined' color='inherit' onClick={() => onTakeOver(taskInstance)}>
            Take over
          </Button>
        )}

        <IconButton size='small' onClick={(e) => onMenu(taskInstance, e.currentTarget)} aria-label='More actions'>
          <MoreHorizIcon fontSize='small' />
        </IconButton>
      </Stack>

      {taskInstance.taskInstanceItems.length > 0 && (
        <Collapse in={expanded} unmountOnExit>
          <TaskCheckList
            taskInstance={taskInstance}
            canComplete={canComplete}
            onToggle={onToggleItem}
            sx={{ mt: 1, ml: 4 }}
          />
        </Collapse>
      )}
    </Paper>
  )
}
