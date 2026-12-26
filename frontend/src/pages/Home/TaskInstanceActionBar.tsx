import { Box, Button, Popover, Stack, TextField, Typography } from '@mui/material'
import React, { useState } from 'react'
import { permissions, type TaskInstanceDto, TaskInstanceStatusSchema } from 'task-service-common'

import type { TaskInstanceActions } from '@/actions'
import { addDaysISO, moveToDay, toISODate, useHasPermission } from '@/utils'

type PickerMode = 'complete' | 'reschedule' | null

type Props = Pick<TaskInstanceActions, 'skip' | 'reopen' | 'reschedule' | 'remind'> & {
  taskInstance: TaskInstanceDto
  onComplete: (taskInstance: TaskInstanceDto) => void
  showReadOnlyLabel?: boolean
}

export const TaskInstanceActionBar: React.FC<Props> = ({
  taskInstance: t,
  onComplete,
  skip,
  reopen,
  reschedule,
  remind,
  showReadOnlyLabel = true,
}) => {
  const canComplete = useHasPermission(permissions.taskInstances.complete)
  const canUpdate = useHasPermission(permissions.taskInstances.update)
  const canNotify = useHasPermission(permissions.taskInstances.notify)

  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null)
  const [pickerMode, setPickerMode] = useState<PickerMode>(null)
  const [selectedDate, setSelectedDate] = useState(toISODate(new Date()))

  const today = toISODate(new Date())
  const tomorrow = addDaysISO(today, 1)
  const minDate =
    pickerMode === 'reschedule' ? tomorrow : t.task?.recurrence ? addDaysISO(today, -t.task.recurrence) : undefined
  const maxDate =
    pickerMode === 'reschedule' ? (t.task?.recurrence ? addDaysISO(today, t.task.recurrence) : undefined) : today

  const openDatePicker = (e: React.MouseEvent<HTMLElement>, mode: 'complete' | 'reschedule') => {
    setAnchorEl(e.currentTarget)
    setSelectedDate(mode === 'reschedule' ? tomorrow : today)
    setPickerMode(mode)
  }

  const closeDatePicker = () => {
    setAnchorEl(null)
    setPickerMode(null)
  }

  const isInvalid = !selectedDate || (!!minDate && selectedDate < minDate) || (!!maxDate && selectedDate > maxDate)

  const handleActionConfirm = () => {
    if (isInvalid || !pickerMode) return
    if (pickerMode === 'complete') {
      onComplete({ ...t, completedAt: selectedDate })
    } else {
      reschedule({ ...t, dueDate: moveToDay(t.dueDate, selectedDate) })
    }
    closeDatePicker()
  }

  const isPending = t.status === TaskInstanceStatusSchema.enum.pending
  const readOnly = !canComplete && !canUpdate && !canNotify

  return (
    <>
      <Stack direction='row' sx={{ flexWrap: 'wrap', gap: 0.75 }}>
        {canComplete &&
          (isPending ? (
            <>
              <Button size='small' variant='outlined' color='inherit' onClick={(e) => openDatePicker(e, 'complete')}>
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
          <Button size='small' variant='outlined' color='inherit' onClick={(e) => openDatePicker(e, 'reschedule')}>
            Reschedule
          </Button>
        )}

        {canNotify && isPending && (
          <Button size='small' variant='outlined' color='inherit' onClick={() => remind(t)}>
            Send reminder
          </Button>
        )}

        {readOnly && showReadOnlyLabel && <Typography color='text.secondary'>Read-only</Typography>}
      </Stack>

      <Popover
        open={!!anchorEl && !!pickerMode}
        anchorEl={anchorEl}
        onClose={closeDatePicker}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        slotProps={{ paper: { sx: { p: 2, width: 300 } } }}
      >
        <TextField
          type='date'
          fullWidth
          margin='dense'
          value={selectedDate}
          onChange={(e) => {
            if (e.target.value) setSelectedDate(e.target.value)
          }}
          slotProps={{ htmlInput: { min: minDate, max: maxDate } }}
        />

        <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1, mt: 2 }}>
          <Button size='small' onClick={closeDatePicker}>
            Cancel
          </Button>
          <Button size='small' onClick={handleActionConfirm} variant='contained' disabled={isInvalid}>
            {pickerMode === 'complete' ? 'Complete' : 'Reschedule'}
          </Button>
        </Box>
      </Popover>
    </>
  )
}
