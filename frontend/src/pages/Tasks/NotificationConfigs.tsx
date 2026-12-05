import AddIcon from '@mui/icons-material/Add'
import DeleteIcon from '@mui/icons-material/Delete'
import { Box, Button, Chip, IconButton, MenuItem, Stack, TextField, Typography } from '@mui/material'
import React from 'react'
import { type LeadTime, leadTimeValues, type TaskDto } from 'task-service-common'

import { DEFAULT_LEAD_TIME, DEFAULT_SEND_TIME } from '@/constants'
import type { FormErrors } from '@/types'
import { inputToSendTime, leadTimeLabel, sendTimeToInput } from '@/utils'

const MAX_CONFIGS = 10

type DraftNotificationConfig = { leadTime: LeadTime; sendTime: string }

type EditorProps = {
  configs: DraftNotificationConfig[]
  errors: FormErrors
  disabled?: boolean
  onChange: (configs: DraftNotificationConfig[]) => void
}

export const NotificationConfigsEditor: React.FC<EditorProps> = ({ configs, errors, disabled, onChange }) => {
  const update = (index: number, patch: Partial<DraftNotificationConfig>) =>
    onChange(configs.map((c, i) => (i === index ? { ...c, ...patch } : c)))

  return (
    <Stack spacing={1}>
      {configs.length === 0 && <Typography color='text.secondary'>No reminders will be sent.</Typography>}

      {configs.map((c, i) => (
        <Stack key={i} direction='row' spacing={1} sx={{ alignItems: 'center' }}>
          <TextField
            select
            size='small'
            label='When'
            value={c.leadTime}
            disabled={disabled}
            onChange={(e) => update(i, { leadTime: e.target.value as LeadTime })}
            sx={{ flex: 1 }}
          >
            {Object.keys(leadTimeValues).map((o) => (
              <MenuItem key={o} value={o}>
                {leadTimeLabel(o)}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            size='small'
            type='time'
            label='At'
            value={sendTimeToInput(c.sendTime)}
            disabled={disabled}
            onChange={(e) => update(i, { sendTime: inputToSendTime(e.target.value) })}
            slotProps={{ inputLabel: { shrink: true } }}
            sx={{ width: 130 }}
          />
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

export const NotificationConfigsView: React.FC<{ task: TaskDto }> = ({ task }) => {
  const configs = task.notificationConfigs ?? []

  if (!configs.length) return <Typography color='text.secondary'>No reminders configured.</Typography>

  return (
    <Stack spacing={1}>
      <Stack direction='row' sx={{ flexWrap: 'wrap', gap: 0.75 }}>
        {configs.map((c, i) => (
          <Chip
            key={c.id ?? i}
            size='small'
            variant='outlined'
            label={`${leadTimeLabel(c.leadTime ?? '')} · ${sendTimeToInput(c.sendTime ?? '')}`}
          />
        ))}
      </Stack>
      <Typography variant='caption' color='text.secondary'>
        (TODO - should allow to add/remove reminders but not edit) Reminders are set when a task is created and can’t be
        edited here.
      </Typography>
    </Stack>
  )
}
