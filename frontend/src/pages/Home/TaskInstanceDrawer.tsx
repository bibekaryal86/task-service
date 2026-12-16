import CloseIcon from '@mui/icons-material/Close'
import {
  Alert,
  Box,
  Button,
  Chip,
  Drawer,
  FormControl,
  IconButton,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import CircularProgress from '@mui/material/CircularProgress'
import React, { useMemo, useState } from 'react'
import {
  AuditActionSchema,
  permissions,
  type TaskInstanceDto,
  type TaskInstanceItemDtoClean,
  TaskInstanceStatusSchema,
} from 'task-service-common'

import type { TaskInstanceActions } from '@/actions'
import { Heading, LogLine, PriorityLabel, TaskCheckList } from '@/components'
import { useMembers } from '@/contexts'
import { useReadTaskInstance } from '@/queries'
import { buildTaskInstanceDetailParams, formatDate, getDate, useHasPermission } from '@/utils'

type Handlers = Pick<TaskInstanceActions, 'assign' | 'saveNotes' | 'skip' | 'reopen' | 'reschedule' | 'remind'> & {
  onComplete: (taskInstance: TaskInstanceDto) => void
  onToggleItem: (taskInstance: TaskInstanceDto, taskInstanceItem: TaskInstanceItemDtoClean) => void
}

type Props = Handlers & {
  open: boolean
  taskInstanceId: string | null
  listTaskInstance: TaskInstanceDto | undefined
  onClose: () => void
}

export const TaskInstanceDrawer: React.FC<Props> = ({
  open,
  taskInstanceId,
  listTaskInstance,
  onClose,
  ...handlers
}) => (
  <Drawer
    anchor='right'
    open={open}
    onClose={onClose}
    slotProps={{ paper: { sx: { width: 'min(600px, 100%)', p: 2 } } }}
  >
    {taskInstanceId && (
      <DrawerBody
        key={taskInstanceId}
        id={taskInstanceId}
        fallback={listTaskInstance}
        onClose={onClose}
        {...handlers}
      />
    )}
  </Drawer>
)

type BodyProps = Handlers & {
  id: string
  fallback: TaskInstanceDto | undefined
  onClose: () => void
}

const DrawerBody: React.FC<BodyProps> = ({
  id,
  fallback,
  onClose,
  assign,
  saveNotes,
  onComplete,
  skip,
  reopen,
  reschedule,
  remind,
  onToggleItem,
}) => {
  // The hook has no `enabled` flag, so this component only mounts while a task is open.
  const { data, isLoading, error } = useReadTaskInstance(id, buildTaskInstanceDetailParams())
  const { members, getMember } = useMembers()

  const detail = useMemo(() => (data ? data.taskInstance : undefined), [data])
  const t = detail ?? fallback

  const canComplete = useHasPermission(permissions.taskInstances.complete)
  const canUpdate = useHasPermission(permissions.taskInstances.update)
  const canNotify = useHasPermission(permissions.taskInstances.notify)
  const canAudit = useHasPermission(permissions.taskInstances.audit)

  const [notes, setNotes] = useState(t?.notes ?? '')

  if (!t) {
    return (
      <Box sx={{ display: 'grid', placeItems: 'center', py: 6 }}>
        {error ? <Alert severity='error'>Couldn’t load this task.</Alert> : <CircularProgress />}
      </Box>
    )
  }

  const dueDate = getDate(t.dueDate)
  const assignedTo = getMember(t.assignedTo)
  const originalDueDate = getDate(t.originalDueDate)
  const originalAssignedTo = getMember(t.originalAssignedTo)

  const late = t.status === TaskInstanceStatusSchema.enum.pending && dueDate < new Date()
  const markers: string[] = []
  if (+dueDate !== +originalDueDate) markers.push(`Rescheduled from ${formatDate(originalDueDate)}`)
  if (t.assignedTo !== t.originalAssignedTo) markers.push(`Reassigned from ${originalAssignedTo.member.name}`)

  const readOnly = !canComplete && !canUpdate && !canNotify
  const memberItems = members.map(({ member }) => member)
  const assigneeOptions = memberItems.some((m) => m.id === t.assignedTo)
    ? memberItems
    : [assignedTo.member, ...memberItems]

  const getRecurrenceLabel = (recurrence: number) => `Every ${recurrence} day(s)`

  const member = (id: string) => members.find((m) => m.member.id === id)?.member

  return (
    <>
      <Stack direction='row' sx={{ alignItems: 'center' }}>
        <Typography variant='h6' sx={{ flex: 1, fontWeight: 700 }}>
          {t.task?.title}
        </Typography>
        <IconButton onClick={onClose} aria-label='Close'>
          <CloseIcon />
        </IconButton>
      </Stack>

      <Stack direction='row' spacing={1} sx={{ mt: 1, alignItems: 'center' }}>
        <Chip size='small' variant='outlined' label={t.status} />
        <PriorityLabel priority={t.task?.priority ?? ''} />
        <Typography variant='body2'>
          · due{' '}
          <Box component='b' sx={{ color: late ? 'error.main' : 'inherit' }}>
            {formatDate(t.dueDate)}
          </Box>
        </Typography>
        {t.task?.recurrence && t.task.recurrence > 0 && (
          <Chip size='small' variant='outlined' label={getRecurrenceLabel(t.task?.recurrence)} />
        )}
      </Stack>

      {markers.map((m) => (
        <Alert
          key={m}
          severity='warning'
          icon={false}
          sx={{ mt: 1, py: 0, borderLeft: 3, borderColor: 'warning.main', borderRadius: 0 }}
        >
          {m}
        </Alert>
      ))}

      <Heading>Assignee</Heading>
      <FormControl size='small' fullWidth disabled={!canUpdate}>
        <Select value={t.assignedTo} onChange={(e) => assign(t, e.target.value)}>
          {assigneeOptions.map((m) => (
            <MenuItem key={m.id} value={m.id}>
              {m.name}
            </MenuItem>
          ))}
        </Select>
      </FormControl>

      {t.taskInstanceItems.length > 0 && (
        <>
          <Heading>
            Checklist ({t.taskInstanceItems.filter((x) => x.isCompleted).length}/{t.taskInstanceItems.length})
          </Heading>
          <TaskCheckList taskInstance={t} canComplete={canComplete} onToggle={onToggleItem} />
        </>
      )}

      <Heading>Notes</Heading>
      <TextField
        fullWidth
        multiline
        minRows={2}
        size='small'
        placeholder='Add a note…'
        disabled={!canUpdate}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        onBlur={() => notes !== t.notes && saveNotes(t, notes)}
      />

      <Heading>Actions</Heading>
      <Stack direction='row' sx={{ flexWrap: 'wrap', gap: 0.75 }}>
        {canComplete &&
          (t.status === TaskInstanceStatusSchema.enum.pending ? (
            <>
              <Button size='small' variant='outlined' color='inherit' onClick={() => onComplete(t)}>
                Complete
              </Button>
              <Button size='small' variant='outlined' color='inherit' onClick={() => skip(t)}>
                Skip
              </Button>
            </>
          ) : (
            <Button size='small' variant='outlined' color='inherit' onClick={() => reopen(t)}>
              Reopen
            </Button>
          ))}
        {canUpdate && (
          <Button size='small' variant='outlined' color='inherit' onClick={() => reschedule(t)}>
            Reschedule +1 day
          </Button>
        )}
        {canNotify && t.status === TaskInstanceStatusSchema.enum.pending && (
          <Button size='small' variant='outlined' color='inherit' onClick={() => remind(t)}>
            Send reminder
          </Button>
        )}
        {readOnly && <Typography color='text.secondary'>Read-only</Typography>}
      </Stack>

      <Heading>Previous Instances</Heading>
      <Stack spacing={1}>
        {t.previousInstances.length > 0 ? (
          <>
            {t.previousInstances.map((i) => (
              <Typography key={i.id} variant='body2'>
                {' '}
                {i.status.toUpperCase()} · {member(i.completedBy ?? i.assignedTo)?.name ?? 'Unknown Member'} ·{' '}
                {formatDate(i.dueDate)} · {formatDate(i.completedAt)}
              </Typography>
            ))}
          </>
        ) : (
          <Typography color='text.secondary'>No previous instances</Typography>
        )}
      </Stack>

      {canAudit && (
        <>
          <Heading>History (newest first)</Heading>
          {isLoading && <CircularProgress />}
          {!isLoading && t.history.length === 0 && <Typography color='text.secondary'>No history</Typography>}
          {t.history.map((h, i) => (
            <LogLine key={i}>
              {h.action === AuditActionSchema.enum.INSERT ? 'Record created' : 'Record updated'} · by {h.changedByUser}{' '}
              · {formatDate(h.changedAt)}
            </LogLine>
          ))}
          {t.history.length > 0 && (
            <Typography variant='body2' color='text.secondary' sx={{ mt: 0.5 }}>
              1–{t.history.length} of {t.history.length}
            </Typography>
          )}
        </>
      )}
    </>
  )
}
