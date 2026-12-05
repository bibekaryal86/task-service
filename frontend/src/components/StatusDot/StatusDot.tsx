import { Box } from '@mui/material'
import React from 'react'

export const StatusDot: React.FC<{ color: string; size?: number }> = ({ color, size = 8 }) => (
  <Box component='span' sx={{ width: size, height: size, borderRadius: '50%', bgcolor: color, flexShrink: 0 }} />
)
