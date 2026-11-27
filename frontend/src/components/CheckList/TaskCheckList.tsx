import { Checkbox, FormControlLabel, FormGroup, type SxProps, type Theme } from '@mui/material'
import React from 'react'
import type { TaskInstanceDto, TaskInstanceItemDtoClean } from 'task-service-common'

type ChecklistProps = {
  taskInstance: TaskInstanceDto
  canComplete: boolean
  onToggle: (task: TaskInstanceDto, item: TaskInstanceItemDtoClean) => void
  sx?: SxProps<Theme>
}

export const TaskCheckList: React.FC<ChecklistProps> = ({ taskInstance, canComplete, onToggle, sx }) => (
  <FormGroup sx={sx}>
    {taskInstance.taskInstanceItems.map((item) => (
      <FormControlLabel
        key={item.id}
        label={item.title}
        disabled={!canComplete}
        control={<Checkbox size='small' checked={item.isCompleted} onChange={() => onToggle(taskInstance, item)} />}
      />
    ))}
  </FormGroup>
)
