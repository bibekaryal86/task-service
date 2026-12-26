import CloseIcon from '@mui/icons-material/Close'
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Divider,
  Drawer,
  IconButton,
  MenuItem,
  Stack,
  Table,
  TableContainer,
  TableHead,
  TableCell,
  TableRow,
  TextField,
  Typography,
  TableBody,
} from '@mui/material'
import React, { useMemo, useState } from 'react'
import { type MemberDto, permissions, TaskCreateSchema, type TaskDtoClean, TaskUpdateSchema } from 'task-service-common'
import type { TaskDto } from 'task-service-common'

import { NotificationConfigsEditor, NotificationConfigsManager } from './NotificationConfigs.tsx'
import { TaskForm } from './TaskForm'
import { TaskItemsEditor, TaskItemsManager } from './TaskItems.tsx'

import type { TaskActions } from '@/actions'
import { Heading } from '@/components'
import { UPCOMING_INSTANCES } from '@/constants'
import { useMembers } from '@/contexts'
import { useReadTask } from '@/queries'
import type { FormErrors, TaskFormValues } from '@/types'
import {
  buildTaskDetailParams,
  formatDate,
  isoToLocalInput,
  issuesToErrors,
  localInputToIso,
  useHasPermission,
} from '@/utils'

export type DrawerTarget = { kind: 'create'; initial: TaskFormValues } | { kind: 'edit'; id: string }

type Shared = {
  taskAreas: string[]
  members: MemberDto[]
  actions: TaskActions
  onClose: () => void
}

type Props = Shared & {
  open: boolean
  target: DrawerTarget | null
  /** Row from the already-loaded list, shown instantly while the detail loads. */
  listTask: TaskDto | undefined
}

const taskToForm = (t: TaskDtoClean): TaskFormValues => ({
  title: t.title,
  description: t.description ?? '',
  recurrence: t.recurrence,
  priority: t.priority,
  effort: t.effort,
  taskArea: t.taskArea ?? [],
  assignedTo: t.assignedTo,
  startDate: isoToLocalInput(t.startDate),
  endDate: isoToLocalInput(t.endDate),
  isActive: t.isActive,
  items: [],
  notificationConfigs: [],
})

const buildCreateInput = (v: TaskFormValues) => ({
  title: v.title.trim(),
  description: v.description.trim() || undefined,
  recurrence: v.recurrence,
  priority: v.priority,
  effort: v.effort,
  taskArea: v.taskArea.length ? v.taskArea : undefined,
  assignedTo: v.assignedTo,
  startDate: localInputToIso(v.startDate),
  endDate: localInputToIso(v.endDate) ?? null,
  isActive: v.isActive,
  items: v.items
    .filter((i) => i.title.trim())
    .map((i) => ({ title: i.title.trim(), description: i.description.trim() || undefined })),
  notificationConfigs: v.notificationConfigs,
})

/** Sends only what changed (the update schema is partial and strict). */
const buildUpdateInput = (initial: TaskFormValues, v: TaskFormValues) => {
  const input: Record<string, unknown> = {}

  if (v.title.trim() !== initial.title) input.title = v.title.trim()
  if (v.description.trim() !== initial.description) input.description = v.description.trim()
  if (v.recurrence !== initial.recurrence) input.recurrence = v.recurrence
  if (v.priority !== initial.priority) input.priority = v.priority
  if (v.effort !== initial.effort) input.effort = v.effort
  if (JSON.stringify(v.taskArea) !== JSON.stringify(initial.taskArea)) input.taskArea = v.taskArea
  if (v.assignedTo !== initial.assignedTo) input.assignedTo = v.assignedTo
  if (v.startDate !== initial.startDate) input.startDate = localInputToIso(v.startDate)
  if (v.endDate !== initial.endDate) input.endDate = localInputToIso(v.endDate) ?? null
  if (v.isActive !== initial.isActive) input.isActive = v.isActive

  return { input, changed: Object.keys(input).length > 0 }
}

/** The update schema sees only what changed, so what depends on the other fields is checked here. */
const checkDates = (v: TaskFormValues): FormErrors => {
  if (!v.startDate) return { startDate: 'Start date is required' }
  if (v.endDate && new Date(v.endDate) <= new Date(v.startDate)) return { endDate: 'endDate must be after startDate' }
  return {}
}

export const TaskDrawer: React.FC<Props> = ({ open, target, listTask, ...shared }) => (
  <Drawer
    anchor='right'
    open={open}
    onClose={shared.onClose}
    slotProps={{ paper: { sx: { width: 'min(600px, 100%)', p: 2 } } }}
  >
    {target?.kind === 'create' && <CreatePanel initial={target.initial} {...shared} />}
    {target?.kind === 'edit' && <EditPanel key={target.id} id={target.id} listTask={listTask} {...shared} />}
  </Drawer>
)

const PanelHeader: React.FC<{ title: string; onClose: () => void }> = ({ title, onClose }) => (
  <Stack direction='row' sx={{ alignItems: 'center', mb: 1.5 }}>
    <Typography variant='h6' sx={{ flex: 1, fontWeight: 700 }}>
      {title}
    </Typography>
    <IconButton onClick={onClose} aria-label='Close'>
      <CloseIcon />
    </IconButton>
  </Stack>
)

const CreatePanel: React.FC<Shared & { initial: TaskFormValues }> = ({
  initial,
  members,
  taskAreas,
  actions,
  onClose,
}) => {
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState<FormErrors>({})
  const busy = actions.pending.create

  const patch = (p: Partial<TaskFormValues>) => setValues((v) => ({ ...v, ...p }))

  const submit = () => {
    const parsed = TaskCreateSchema.safeParse(buildCreateInput(values))
    if (!parsed.success) {
      setErrors(issuesToErrors(parsed.error.issues))
      return
    }
    setErrors({})
    actions.createTask(parsed.data, onClose)
  }

  return (
    <>
      <PanelHeader title='New task' onClose={onClose} />

      {errors._form && (
        <Alert severity='error' sx={{ mb: 1.5 }}>
          {errors._form}
        </Alert>
      )}

      <TaskForm
        values={values}
        errors={errors}
        members={members}
        taskAreas={taskAreas}
        disabled={busy}
        onChange={patch}
      />

      <Heading>Checklist</Heading>
      <TaskItemsEditor items={values.items} errors={errors} disabled={busy} onChange={(items) => patch({ items })} />

      <Heading>Reminders</Heading>
      <NotificationConfigsEditor
        configs={values.notificationConfigs}
        errors={errors}
        disabled={busy}
        onChange={(notificationConfigs) => patch({ notificationConfigs })}
      />

      <Alert severity='info' sx={{ mt: 2.5 }}>
        The first instances are generated when you save. Later ones are created automatically.
      </Alert>

      <Stack direction='row' spacing={1} sx={{ justifyContent: 'flex-end', mt: 2.5 }}>
        <Button color='inherit' onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button variant='contained' onClick={submit} disabled={busy}>
          {busy ? 'Creating…' : 'Create task'}
        </Button>
      </Stack>
    </>
  )
}

const EditPanel: React.FC<Shared & { id: string; listTask: TaskDto | undefined }> = ({ id, listTask, ...shared }) => {
  // The hook has no `enabled` flag, so this panel only mounts while a task is open.
  const { data, error } = useReadTask(id, buildTaskDetailParams())
  const task = data?.task ?? listTask

  if (!task) {
    return (
      <>
        <PanelHeader title='Task' onClose={shared.onClose} />
        <Box sx={{ display: 'grid', placeItems: 'center', py: 6 }}>
          {error ? <Alert severity='error'>Couldn’t load this task.</Alert> : <CircularProgress />}
        </Box>
      </>
    )
  }

  return <EditForm key={task.id} task={task} {...shared} />
}

const EditForm: React.FC<Shared & { task: TaskDto }> = ({ task, taskAreas, actions, onClose }) => {
  const initial = useMemo(() => taskToForm(task), [task])
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState<FormErrors>({})
  const [confirmDelete, setConfirmDelete] = useState(false)

  const canUpdate = useHasPermission(permissions.tasks.update)
  const canDelete = useHasPermission(permissions.tasks.delete)

  const { members: membersWithColor } = useMembers()
  const members = membersWithColor.map(({ member }) => member)

  const { input, changed } = useMemo(() => buildUpdateInput(initial, values), [initial, values])
  const busy = actions.pending.update || actions.pending.delete

  const save = () => {
    const dateErrors = checkDates(values)
    if (Object.keys(dateErrors).length > 0) {
      setErrors(dateErrors)
      return
    }
    const parsed = TaskUpdateSchema.safeParse(input)
    if (!parsed.success) {
      setErrors(issuesToErrors(parsed.error.issues))
      return
    }
    setErrors({})
    actions.updateTask(task.id, parsed.data, (saved) => saved && setValues(taskToForm(saved)))
  }

  const updatedBy = task.updatedByUser ? ` by ${task.updatedByUser}` : ''

  return (
    <>
      <PanelHeader title={task.title} onClose={onClose} />

      {errors._form && (
        <Alert severity='error' sx={{ mb: 1.5 }}>
          {errors._form}
        </Alert>
      )}

      <TaskForm
        values={values}
        errors={errors}
        members={members}
        taskAreas={taskAreas}
        disabled={busy || !canUpdate}
        onChange={(p) => setValues((v) => ({ ...v, ...p }))}
      />

      {canUpdate && (
        <Stack direction='row' spacing={1} sx={{ justifyContent: 'flex-end', mt: 1.5 }}>
          <Button color='inherit' disabled={!changed || busy} onClick={() => (setValues(initial), setErrors({}))}>
            Reset
          </Button>
          <Button variant='contained' disabled={!changed || busy} onClick={save}>
            {actions.pending.update ? 'Saving…' : 'Save changes'}
          </Button>
        </Stack>
      )}

      <Heading>Checklist</Heading>
      <TaskItemsManager task={task} actions={actions} />

      <Heading>Reminders</Heading>
      <NotificationConfigsManager task={task} actions={actions} />

      <Heading>Instances</Heading>
      <InstancesSection task={task} members={members} actions={actions} />

      <Divider sx={{ mt: 3 }} />
      <Stack direction='row' sx={{ alignItems: 'center', mt: 1.5 }}>
        <Typography variant='caption' color='text.secondary' sx={{ flex: 1 }}>
          Updated {formatDate(task.updatedAt)}
          {updatedBy}
        </Typography>
        {canDelete && (
          <Button color='error' disabled={busy} onClick={() => setConfirmDelete(true)}>
            Delete task
          </Button>
        )}
      </Stack>

      <Dialog open={confirmDelete} onClose={() => setConfirmDelete(false)} maxWidth='xs'>
        <DialogTitle>Delete “{task.title}”?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            This can’t be undone. To just stop new instances, turn the task off with the Active switch instead.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button color='inherit' onClick={() => setConfirmDelete(false)}>
            Cancel
          </Button>
          <Button
            color='error'
            onClick={() => {
              setConfirmDelete(false)
              actions.deleteTask(task.id, task.title, onClose)
            }}
          >
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </>
  )
}

const InstancesSection: React.FC<{ task: TaskDto; members: MemberDto[]; actions: TaskActions }> = ({
  task,
  members,
  actions,
}) => {
  const canAdd = useHasPermission(permissions.taskInstances.create)

  const [due, setDue] = useState('')
  const [assignee, setAssignee] = useState('')

  const { pending, done, upcoming, completed } = useMemo(() => {
    const list = task.taskInstances
    return {
      pending: list.filter((i) => i.status === 'pending').length,
      done: list.filter((i) => i.status === 'completed').length,
      upcoming: list
        .filter((i) => i.status === 'pending')
        .sort((a, b) => +new Date(a.dueDate) - +new Date(b.dueDate))
        .slice(0, UPCOMING_INSTANCES),
      completed: list
        .filter((i) => i.status === 'completed')
        .sort((a, b) => +new Date(b.dueDate) - +new Date(a.dueDate)) // latest first
        .slice(0, UPCOMING_INSTANCES),
    }
  }, [task.taskInstances])

  const add = () => {
    const dueDate = localInputToIso(due)
    if (!dueDate) return
    actions.addInstance(
      { taskId: task.id, dueDate, status: 'pending', ...(assignee ? { assignedTo: assignee } : {}) },
      () => {
        setDue('')
        setAssignee('')
      },
    )
  }

  const member = (id: string) => members.find((m) => m.id === id)

  return (
    <Stack spacing={1}>
      {task.taskInstances.length > 0 ? (
        <>
          <Typography variant='body2' color='text.secondary'>
            {pending} pending · {done} completed
          </Typography>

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
                {[...upcoming, ...completed].map((i) => (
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
        <Typography color='text.secondary'>No instances yet.</Typography>
      )}

      {canAdd && (
        <>
          <Typography variant='subtitle2' sx={{ pt: 1 }}>
            Add a one-off instance
          </Typography>
          <Stack direction='row' spacing={1}>
            <TextField
              size='small'
              type='datetime-local'
              label='Due'
              value={due}
              onChange={(e) => setDue(e.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
              sx={{ flex: 1 }}
            />
            <TextField
              select
              size='small'
              label='Assignee'
              value={assignee}
              onChange={(e) => setAssignee(e.target.value)}
              sx={{ flex: 1 }}
            >
              <MenuItem value=''>Task’s assignee</MenuItem>
              {members.map((m) => (
                <MenuItem key={m.id} value={m.id}>
                  {m.name}
                </MenuItem>
              ))}
            </TextField>
            <Button variant='outlined' color='inherit' disabled={!due || actions.pending.instance} onClick={add}>
              Add
            </Button>
          </Stack>
        </>
      )}
    </Stack>
  )
}
