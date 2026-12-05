import { TextField } from '@mui/material'
import type { SxProps, Theme } from '@mui/material'
import type { ReactNode } from 'react'

import type { Option } from '@/utils'

export interface EnumSelectProps<K extends string> {
  id?: string
  options: readonly Option<K>[]
  value: K | undefined
  onChange: (value: K) => void
  placeholder?: string
  disabled?: boolean
  // Optional, for use inside forms
  label?: string
  required?: boolean
  error?: boolean
  helperText?: ReactNode
  fullWidth?: boolean
  size?: 'small' | 'medium'
  sx?: SxProps<Theme>
}

export function EnumSelect<K extends string>({
  options,
  value,
  onChange,
  placeholder,
  label,
  size = 'small',
  ...rest
}: EnumSelectProps<K>) {
  return (
    <TextField
      select
      size={size}
      label={label}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value as K)}
      slotProps={{
        select: { native: true },
        ...(label ? { inputLabel: { shrink: true } } : {}),
      }}
      {...rest}
    >
      {placeholder && (
        <option value='' disabled>
          {placeholder}
        </option>
      )}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </TextField>
  )
}
