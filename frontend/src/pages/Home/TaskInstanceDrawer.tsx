import CloseIcon from '@mui/icons-material/Close'
import {
  Alert,
  Box,
  Chip,
  Drawer,
  FormControl,
  IconButton,
  MenuItem,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material'
import CircularProgress from '@mui/material/CircularProgress'
import React, { useMemo, useState } from 'react'
import { AuditActionSchema, permissions, type TaskInstanceDto, TaskInstanceStatusSchema } from 'task-service-common'

import { TaskInstanceActionBar } from './TaskInstanceActionBar.tsx'

import { Heading, LogLine, PriorityLabel, TaskCheckList } from '@/components'
import { useMembers } from '@/contexts'
import { useReadTaskInstance } from '@/queries'
import type { TaskInstanceHandlers } from '@/types'
import { buildTaskInstanceDetailParams, formatDate, getDate, useHasPermission } from '@/utils'

type Props = TaskInstanceHandlers & {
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

type BodyProps = TaskInstanceHandlers & {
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
  if (+dueDate !== +originalDueDate) markers.push(`Rescheduled from ${formatDate(originalDueDate, undefined, true)}`)
  if (t.assignedTo !== t.originalAssignedTo) markers.push(`Reassigned from ${originalAssignedTo.member.name}`)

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
        {!!t.task?.recurrence && <Chip size='small' variant='outlined' label={getRecurrenceLabel(t.task.recurrence)} />}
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
      <TaskInstanceActionBar
        key={t.id}
        taskInstance={t}
        onComplete={onComplete}
        skip={skip}
        reopen={reopen}
        reschedule={reschedule}
        remind={remind}
      />

      <Heading>Previous Instances</Heading>
      <Stack spacing={1}>
        {t.previousInstances.length > 0 ? (
          <>
            <TableContainer sx={{ mt: 1, variant: 'outlined' }}>
              <Table size='small' aria-label='Task instances'>
                <TableHead>
                  <TableRow>
                    <TableCell>Assigned To</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell>Due Date</TableCell>
                    <TableCell>Completed Date</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {t.previousInstances.map((i) => (
                    <TableRow key={i.id} hover>
                      <TableCell>
                        {member(i.assignedTo)?.name ?? 'Unknown Member'}
                        {i.completedBy && i.completedBy !== i.assignedTo && (
                          <Typography variant='caption' color='text.secondary' sx={{ display: 'block' }}>
                            Completed by {member(i.completedBy)?.name ?? 'Unknown Member'}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell>{i.status.toUpperCase()}</TableCell>
                      <TableCell>{formatDate(i.dueDate)}</TableCell>
                      <TableCell>{i.completedAt ? formatDate(i.completedAt) : '-'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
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
