import CircleIcon from '@mui/icons-material/Circle'
import { Stack, Typography } from '@mui/material'
import React from 'react'

import { capitalizeFirstLetter } from '@/utils'

const PRIORITY_COLOR: Record<string, string> = {
  high: 'error.main',
  medium: 'warning.main',
  low: 'success.main',
}

export const PriorityLabel: React.FC<{ priority: string }> = ({ priority }) => (
  <Stack
    direction='row'
    spacing={0.5}
    sx={{ alignItems: 'center', color: PRIORITY_COLOR[priority] ?? 'text.secondary' }}
  >
    {''}
    <CircleIcon sx={{ fontSize: 9 }} />
    <Typography variant='body2' color='inherit'>
      {capitalizeFirstLetter(priority)}
    </Typography>
  </Stack>
)
