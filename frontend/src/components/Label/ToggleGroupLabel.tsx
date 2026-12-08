import { FormControl, FormLabel, ToggleButtonGroup, type ToggleButtonGroupProps } from '@mui/material'
import React from 'react'

export const ToggleGroupLabel = ({
  label,
  children,
  ...props
}: {
  label: string
  children: React.ReactNode
} & ToggleButtonGroupProps) => (
  <FormControl component='fieldset' sx={{ minWidth: 0, width: '100%' }}>
    <FormLabel component='legend' sx={{ mb: 0.5, fontSize: 12 }}>
      {label}
    </FormLabel>
    <ToggleButtonGroup
      size='small'
      exclusive
      {...props}
      sx={{
        width: '100%',
        flexWrap: 'wrap',
        '& .MuiToggleButton-root': {
          flex: 1,
          whiteSpace: 'nowrap',
        },
      }}
    >
      {children}
    </ToggleButtonGroup>
  </FormControl>
)
