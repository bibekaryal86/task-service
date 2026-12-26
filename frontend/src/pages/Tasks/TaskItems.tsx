import AddIcon from '@mui/icons-material/Add'
import DeleteIcon from '@mui/icons-material/Delete'
import { Box, Button, IconButton, Stack, Switch, TextField, Typography } from '@mui/material'
import React, { useMemo, useState } from 'react'
import { PAGE_DEFAULT_LIMIT, permissions, type TaskDto, type TaskItemUpdateRequest } from 'task-service-common'

import type { TaskActions } from '@/actions'
import type { DraftTaskItem, FormErrors } from '@/types'
import { useHasPermission } from '@/utils'

type DraftProps = {
  items: DraftTaskItem[]
  errors: FormErrors
  disabled?: boolean
  onChange: (items: DraftTaskItem[]) => void
}

export const TaskItemsEditor: React.FC<DraftProps> = ({ items, errors, disabled, onChange }) => {
  const update = (index: number, patch: Partial<DraftTaskItem>) =>
    onChange(items.map((it, i) => (i === index ? { ...it, ...patch } : it)))

  return (
    <Stack spacing={1}>
      {items.length === 0 && <Typography color='text.secondary'>No checklist items.</Typography>}

      {items.map((item, i) => (
        <Stack key={i} direction='row' spacing={1} sx={{ alignItems: 'flex-start' }}>
          <Stack spacing={0.75} sx={{ flex: 1 }}>
            <TextField
              size='small'
              label={`Item ${i + 1}`}
              value={item.title}
              error={!!errors[`items.${i}.title`]}
              helperText={errors[`items.${i}.title`]}
              disabled={disabled}
              onChange={(e) => update(i, { title: e.target.value })}
            />
            {/*<TextField*/}
            {/*  size='small'*/}
            {/*  label='Description (optional)'*/}
            {/*  value={item.description}*/}
            {/*  disabled={disabled}*/}
            {/*  onChange={(e) => update(i, { description: e.target.value })}*/}
            {/*/>*/}
          </Stack>
          <IconButton
            aria-label='Remove item'
            disabled={disabled}
            onClick={() => onChange(items.filter((_, idx) => idx !== i))}
          >
            <DeleteIcon fontSize='small' />
          </IconButton>
        </Stack>
      ))}

      <Box>
        <Button
          size='small'
          startIcon={<AddIcon />}
          disabled={disabled || items.length >= PAGE_DEFAULT_LIMIT}
          onClick={() => onChange([...items, { title: '', description: '' }])}
        >
          Add item
        </Button>
      </Box>
    </Stack>
  )
}

type ItemRowProps = {
  title: string
  isActive: boolean
  disabled: boolean
  onSave: (patch: TaskItemUpdateRequest) => void
}

const TaskItemRow: React.FC<ItemRowProps> = ({ title, isActive, disabled, onSave }) => {
  const [draft, setDraft] = useState(title)

  const commit = () => {
    const next = draft.trim()
    if (!next) return setDraft(title) // titles can't be empty
    if (next !== title) onSave({ title: next })
  }

  return (
    <Stack direction='row' spacing={1} sx={{ alignItems: 'center', opacity: isActive ? 1 : 0.55 }}>
      <TextField
        size='small'
        fullWidth
        value={draft}
        disabled={disabled}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      <Switch
        size='small'
        checked={isActive}
        disabled={disabled}
        onChange={(_, checked) => onSave({ isActive: checked })}
      />
    </Stack>
  )
}

export const TaskItemsManager: React.FC<{ task: TaskDto; actions: TaskActions }> = ({ task, actions }) => {
  const canAdd = useHasPermission(permissions.taskItems.create)
  const canUpdate = useHasPermission(permissions.taskItems.update)

  const [title, setTitle] = useState('')
  const items = useMemo(() => [...task.taskItems].sort((a, b) => a.position - b.position), [task.taskItems])
  const nextPosition = items.reduce((max, it) => Math.max(max, it.position), 0) + 1

  const add = () => {
    const t = title.trim()
    if (!t) return
    actions.addItem(task.id, { title: t, position: nextPosition, isActive: true })
    setTitle('')
  }

  return (
    <Stack spacing={1}>
      {items.length === 0 && <Typography color='text.secondary'>No checklist items.</Typography>}

      {items.map((item) => (
        <TaskItemRow
          key={`${item.id}:${item.title}`}
          title={item.title}
          isActive={item.isActive}
          disabled={!canUpdate}
          onSave={(patch) => actions.updateItem(task.id, item.id, patch)}
        />
      ))}

      {canAdd && (
        <Stack direction='row' spacing={1}>
          <TextField
            size='small'
            fullWidth
            placeholder='New item'
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && add()}
          />
          <Button
            variant='outlined'
            color='inherit'
            disabled={!title.trim() || items.length >= PAGE_DEFAULT_LIMIT}
            onClick={add}
          >
            Add
          </Button>
        </Stack>
      )}
      {canUpdate && (
        <Typography variant='caption' color='text.secondary'>
          Items can’t be deleted. Switch one off to retire it.
        </Typography>
      )}
    </Stack>
  )
}
