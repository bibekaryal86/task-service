import AddIcon from '@mui/icons-material/Add'
import CancelIcon from '@mui/icons-material/Cancel'
import DeleteIcon from '@mui/icons-material/Delete'
import { Box, Button, Chip, IconButton, MenuItem, Stack, TextField, Typography } from '@mui/material'
import React, { useState } from 'react'
import { type LeadTime, leadTimeValues, permissions, type TaskDto } from 'task-service-common'

import type { TaskActions } from '@/actions'
import { DEFAULT_LEAD_TIME, DEFAULT_SEND_TIME } from '@/constants'
import type { FormErrors } from '@/types'
import {
  inputToSendTime,
  isSameReminder,
  leadTimeLabel,
  reminderLabel,
  sendTimeToInput,
  useHasPermission,
  usesSendTime,
} from '@/utils'

const MAX_CONFIGS = 10

type DraftNotificationConfig = { leadTime: LeadTime; sendTime: string }

type EditorProps = {
  configs: DraftNotificationConfig[]
  errors: FormErrors
  disabled?: boolean
  onChange: (configs: DraftNotificationConfig[]) => void
}

type FieldsProps = {
  value: DraftNotificationConfig
  disabled?: boolean | undefined
  onChange: (patch: Partial<DraftNotificationConfig>) => void
}

const ReminderFields: React.FC<FieldsProps> = ({ value, disabled, onChange }) => (
  <>
    <TextField
      select
      size='small'
      label='When'
      value={value.leadTime}
      disabled={disabled}
      onChange={(e) => {
        const leadTime = e.target.value as LeadTime
        // An unused send time goes back to the default, so that two equal reminders are recognized as duplicates
        onChange(usesSendTime(leadTime) ? { leadTime } : { leadTime, sendTime: DEFAULT_SEND_TIME })
      }}
      sx={{ flex: 1 }}
    >
      {Object.keys(leadTimeValues).map((o) => (
        <MenuItem key={o} value={o}>
          {leadTimeLabel(o)}
        </MenuItem>
      ))}
    </TextField>
    {usesSendTime(value.leadTime) && (
      <TextField
        size='small'
        type='time'
        label='At'
        value={sendTimeToInput(value.sendTime)}
        disabled={disabled}
        onChange={(e) => onChange({ sendTime: inputToSendTime(e.target.value) })}
        slotProps={{ inputLabel: { shrink: true } }}
        sx={{ width: 130 }}
      />
    )}
  </>
)

export const NotificationConfigsEditor: React.FC<EditorProps> = ({ configs, errors, disabled, onChange }) => {
  const update = (index: number, patch: Partial<DraftNotificationConfig>) =>
    onChange(configs.map((c, i) => (i === index ? { ...c, ...patch } : c)))

  return (
    <Stack spacing={1}>
      {configs.length === 0 && <Typography color='text.secondary'>No reminders will be sent.</Typography>}

      {configs.map((c, i) => (
        <Stack key={i} direction='row' spacing={1} sx={{ alignItems: 'center' }}>
          <ReminderFields value={c} disabled={disabled} onChange={(patch) => update(i, patch)} />
          <IconButton
            aria-label='Remove reminder'
            disabled={disabled}
            onClick={() => onChange(configs.filter((_, idx) => idx !== i))}
          >
            <DeleteIcon fontSize='small' />
          </IconButton>
        </Stack>
      ))}

      {errors.notificationConfigs && (
        <Typography variant='caption' color='error'>
          {errors.notificationConfigs}
        </Typography>
      )}

      <Box>
        <Button
          size='small'
          startIcon={<AddIcon />}
          disabled={disabled || configs.length >= MAX_CONFIGS}
          onClick={() => onChange([...configs, { leadTime: DEFAULT_LEAD_TIME, sendTime: DEFAULT_SEND_TIME }])}
        >
          Add reminder
        </Button>
      </Box>
    </Stack>
  )
}

/** The reminders of an existing task. Each change is saved straight away, and a reminder can't be edited. */
export const NotificationConfigsManager: React.FC<{ task: TaskDto; actions: TaskActions }> = ({ task, actions }) => {
  const canAdd = useHasPermission(permissions.notificationConfigs.create)
  const canRemove = useHasPermission(permissions.notificationConfigs.update)

  const [draft, setDraft] = useState<DraftNotificationConfig>({
    leadTime: DEFAULT_LEAD_TIME,
    sendTime: DEFAULT_SEND_TIME,
  })

  const configs = task.notificationConfigs.filter((c) => c.isActive)
  const exists = configs.some((c) => isSameReminder(c, draft))
  const full = configs.length >= MAX_CONFIGS
  const busy = actions.pending.reminder

  return (
    <Stack spacing={1.5}>
      {configs.length === 0 && <Typography color='text.secondary'>No reminders configured.</Typography>}

      {configs.length > 0 && (
        <Stack direction='row' sx={{ flexWrap: 'wrap', gap: 0.75 }}>
          {configs.map((c) => {
            const label = reminderLabel(c)
            return (
              <Chip
                key={c.id}
                size='small'
                variant='outlined'
                label={label}
                disabled={busy}
                {...(canRemove && {
                  onDelete: () => actions.removeReminder(task.id, c.id),
                  deleteIcon: <CancelIcon role='button' aria-label={`Remove reminder ${label}`} aria-hidden={false} />,
                })}
              />
            )
          })}
        </Stack>
      )}

      {canAdd && (
        <Stack direction='row' spacing={1} sx={{ alignItems: 'center' }}>
          <ReminderFields value={draft} disabled={busy} onChange={(patch) => setDraft((d) => ({ ...d, ...patch }))} />
          <Button
            variant='outlined'
            color='inherit'
            disabled={busy || exists || full || !draft.sendTime}
            onClick={() => actions.addReminder(task, draft)}
          >
            Add
          </Button>
        </Stack>
      )}

      {canAdd && (exists || full) && (
        <Typography variant='caption' color='text.secondary'>
          {full ? `A task can have at most ${MAX_CONFIGS} reminders.` : 'This reminder is already set.'}
        </Typography>
      )}
    </Stack>
  )
}
