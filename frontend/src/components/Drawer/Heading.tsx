import { Typography } from '@mui/material'
import React from 'react'

export const Heading: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Typography
    variant='overline'
    component='h3'
    color='text.secondary'
    sx={{ display: 'block', mt: 2, mb: 0.5, lineHeight: 1.8, fontWeight: 'bold' }}
  >
    {children}
  </Typography>
)
