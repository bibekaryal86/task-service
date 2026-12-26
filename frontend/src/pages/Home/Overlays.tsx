import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Menu,
  MenuItem,
} from '@mui/material'
import React from 'react'
import { permissions, type TaskInstanceDto, TaskInstanceStatusSchema } from 'task-service-common'

import type { RowMenuTarget } from '@/types'
import { addDaysISO, moveToDay, toISODate, useHasPermission } from '@/utils'

type RowMenuProps = {
  target: RowMenuTarget | null
  onClose: () => void
  onSkip: (task: TaskInstanceDto) => void
  onReschedule: (task: TaskInstanceDto) => void
  onRemind: (task: TaskInstanceDto) => void
  onOpen: (id: string) => void
}

export const RowMenu: React.FC<RowMenuProps> = ({ target, onClose, onSkip, onReschedule, onRemind, onOpen }) => {
  const taskInstance = target?.taskInstance
  const run = (fn: () => void) => () => {
    onClose()
    fn()
  }
  const today = toISODate(new Date())
  // Tomorrow is counted from today, not from the due date, so an overdue task stops being overdue
  const rescheduleTomorrow = (task: TaskInstanceDto) =>
    onReschedule({ ...task, dueDate: moveToDay(task.dueDate, addDaysISO(today, 1)) })
  const isOverdueOrDueToday =
    taskInstance?.status === TaskInstanceStatusSchema.enum.pending && toISODate(new Date(taskInstance.dueDate)) <= today

  const canComplete = useHasPermission(permissions.taskInstances.complete)
  const canUpdate = useHasPermission(permissions.taskInstances.update)
  const canNotify = useHasPermission(permissions.taskInstances.notify)

  return (
    <Menu anchorEl={target?.anchor} open={!!target} onClose={onClose}>
      {taskInstance && canComplete && taskInstance.status === TaskInstanceStatusSchema.enum.pending && (
        <MenuItem onClick={run(() => onSkip(taskInstance))}>Skip</MenuItem>
      )}
      {taskInstance && canUpdate && isOverdueOrDueToday && (
        <MenuItem onClick={run(() => rescheduleTomorrow(taskInstance))}>Reschedule +1 day</MenuItem>
      )}
      {taskInstance && canNotify && taskInstance.status === TaskInstanceStatusSchema.enum.pending && (
        <MenuItem onClick={run(() => onRemind(taskInstance))}>Send reminder</MenuItem>
      )}
      {taskInstance && <MenuItem onClick={run(() => onOpen(taskInstance.id))}>Open details</MenuItem>}
    </Menu>
  )
}

type ConfirmProps = {
  taskInstance: TaskInstanceDto | null
  onCancel: () => void
  onConfirm: (task: TaskInstanceDto) => void
}

export const ConfirmCompleteDialog: React.FC<ConfirmProps> = ({ taskInstance, onCancel, onConfirm }) => {
  const open = taskInstance ? taskInstance.taskInstanceItems.filter((i) => !i.isCompleted).length : 0

  return (
    <Dialog open={!!taskInstance} onClose={onCancel} maxWidth='xs'>
      <DialogTitle>
        {open} item{open > 1 ? 's aren’t' : ' isn’t'} done.
      </DialogTitle>
      <DialogContent>
        <DialogContentText>Complete them all?</DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button color='inherit' onClick={onCancel}>
          Cancel
        </Button>
        <Button onClick={() => taskInstance && onConfirm(taskInstance)}>Complete all</Button>
      </DialogActions>
    </Dialog>
  )
}
