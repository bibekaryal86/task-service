import { Autocomplete, Box, FormControlLabel, Switch, TextField } from '@mui/material'
import React from 'react'
import type { MemberDto } from 'task-service-common'

import { EnumSelect } from '@/components'
import { MAX_RECURRENCE_DAYS } from '@/constants'
import type { FormErrors, TaskFormValues } from '@/types'
import { describeRecurrence, effortOptions, getNumber, priorityOptions } from '@/utils'

const recurrenceHint = (value: string | number): string => {
  const label = describeRecurrence(value)
  return `${label ? `${label} · ` : ''}0 = once, max ${MAX_RECURRENCE_DAYS}`
}

type Props = {
  values: TaskFormValues
  errors: FormErrors
  members: MemberDto[]
  areaSuggestions: string[]
  disabled: boolean
  onChange: (patch: Partial<TaskFormValues>) => void
}

export const TaskForm: React.FC<Props> = ({ values, errors, members, areaSuggestions, disabled, onChange }) => (
  <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.75 }}>
    <TextField
      required
      size='small'
      label='Title'
      value={values.title}
      error={!!errors.title}
      helperText={errors.title}
      disabled={disabled}
      onChange={(e) => onChange({ title: e.target.value })}
      sx={{ gridColumn: '1 / -1' }}
    />

    <TextField
      multiline
      minRows={2}
      size='small'
      label='Description'
      value={values.description}
      error={!!errors.description}
      helperText={errors.description}
      disabled={disabled}
      onChange={(e) => onChange({ description: e.target.value })}
      sx={{ gridColumn: '1 / -1' }}
    />

    <TextField
      required
      size='small'
      type='number'
      label='Repeat every (days)'
      value={values.recurrence}
      error={!!errors.recurrence}
      helperText={errors.recurrence ?? recurrenceHint(values.recurrence)}
      disabled={disabled}
      onChange={(e) => onChange({ recurrence: getNumber(e.target.value) })}
      slotProps={{ htmlInput: { min: 0, max: MAX_RECURRENCE_DAYS, step: 1, inputMode: 'numeric' } }}
    />

    <EnumSelect
      fullWidth
      label='Assignee'
      value={values.assignedTo}
      options={members.map((m) => ({ value: m.id, label: m.name }))}
      placeholder='Select…'
      error={!!errors.assignedTo}
      helperText={errors.assignedTo}
      disabled={disabled}
      onChange={(assignedTo) => onChange({ assignedTo })}
    />

    <EnumSelect
      fullWidth
      label='Priority'
      value={values.priority}
      options={priorityOptions}
      disabled={disabled}
      onChange={(priority) => onChange({ priority })}
    />

    <EnumSelect
      fullWidth
      label='Effort'
      value={values.effort}
      options={effortOptions}
      disabled={disabled}
      onChange={(effort) => onChange({ effort })}
    />

    <TextField
      required
      size='small'
      type='datetime-local'
      label='Start'
      value={values.startDate}
      error={!!errors.startDate}
      helperText={errors.startDate}
      disabled={disabled}
      onChange={(e) => onChange({ startDate: e.target.value })}
      slotProps={{ inputLabel: { shrink: true } }}
    />
    <TextField
      size='small'
      type='datetime-local'
      label='End (optional)'
      value={values.endDate}
      error={!!errors.endDate}
      helperText={errors.endDate}
      disabled={disabled}
      onChange={(e) => onChange({ endDate: e.target.value })}
      slotProps={{ inputLabel: { shrink: true } }}
    />

    <Autocomplete
      multiple
      freeSolo
      size='small'
      options={areaSuggestions}
      value={values.taskArea}
      disabled={disabled}
      onChange={(_, next) => onChange({ taskArea: [...new Set(next.map((s) => s.trim()).filter(Boolean))] })}
      renderInput={(params) => (
        <TextField {...params} label='Areas' placeholder='Type and press Enter' error={!!errors.taskArea} />
      )}
      sx={{ gridColumn: '1 / -1' }}
    />

    <FormControlLabel
      sx={{ gridColumn: '1 / -1' }}
      label='Active (new instances are generated)'
      control={
        <Switch checked={values.isActive} disabled={disabled} onChange={(_, isActive) => onChange({ isActive })} />
      }
    />
  </Box>
)
