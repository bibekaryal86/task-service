import CheckBoxIcon from '@mui/icons-material/CheckBox'
import CheckBoxOutlineBlankIcon from '@mui/icons-material/CheckBoxOutlineBlank'
import { Stack, Typography } from '@mui/material'
import React from 'react'
import type { TaskInstanceItemDtoClean } from 'task-service-common'

type Props = { items: TaskInstanceItemDtoClean[] }

export const CalendarItemsChecklist: React.FC<Props> = ({ items }) => {
  const doneItems = items.filter((x) => x.isCompleted).length

  return (
    <>
      {items.length > 0 && (
        <Stack sx={{ mt: 0.75 }}>
          <Typography variant='caption' color='text.secondary'>
            Checklist {doneItems}/{items.length}
          </Typography>
          {items.map((x) => (
            <Stack key={x.id} direction='row' sx={{ alignItems: 'center' }} spacing={0.75}>
              {x.isCompleted ? (
                <CheckBoxIcon sx={{ fontSize: 16, color: 'success.main' }} />
              ) : (
                <CheckBoxOutlineBlankIcon sx={{ fontSize: 16, color: 'text.disabled' }} />
              )}
              <Typography variant='body2' color={x.isCompleted ? 'text.secondary' : 'text.primary'}>
                {x.title}
              </Typography>
            </Stack>
          ))}
        </Stack>
      )}
    </>
  )
}
