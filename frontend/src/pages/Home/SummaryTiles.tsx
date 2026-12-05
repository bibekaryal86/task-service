import { Box, ButtonBase, Paper, Typography } from '@mui/material'
import React from 'react'

import { HOME_TASK_GROUPS } from '@/constants'
import type { GroupKey, Groups } from '@/types'

type Props = { groups: Groups; onJump: (key: GroupKey) => void }

export const SummaryTiles: React.FC<Props> = ({ groups, onJump }) => (
  <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 1.25, mb: 2 }}>
    {HOME_TASK_GROUPS.map(({ key, label, danger }) => (
      <Paper
        key={key}
        variant='outlined'
        component={ButtonBase}
        onClick={() => onJump(key)}
        sx={{ display: 'block', textAlign: 'left', px: 1.5, py: 1.25, borderRadius: 2 }}
      >
        <Typography
          component='span'
          sx={{ display: 'block', fontSize: 24, fontWeight: 700, color: danger ? 'error.main' : 'text.primary' }}
        >
          {groups[key].length}
        </Typography>
        <Typography component='span' variant='body2'>
          {label}
        </Typography>
      </Paper>
    ))}
  </Box>
)
