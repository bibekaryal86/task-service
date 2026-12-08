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
  <FormControl component='fieldset'>
    <FormLabel component='legend' sx={{ mb: 0.5, fontSize: 12 }}>
      {label}
    </FormLabel>
    <ToggleButtonGroup size='small' exclusive {...props}>
      {children}
    </ToggleButtonGroup>
  </FormControl>
)
