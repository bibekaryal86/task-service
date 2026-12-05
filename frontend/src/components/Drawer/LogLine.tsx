import { Divider, Typography } from '@mui/material'
import React from 'react'

export const LogLine: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <>
    <Typography variant='body2' sx={{ py: 0.4 }}>
      {children}
    </Typography>
    <Divider />
  </>
)
