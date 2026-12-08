import ClearIcon from '@mui/icons-material/Clear'
import { Chip, TextField, type ChipProps, type SxProps, type Theme } from '@mui/material'
import React, { useState } from 'react'

interface AutoCompleteSingleProps {
  value: string
  onChange: (value: string) => void
  label: string
  placeholder?: string
  helperText?: string
  error?: boolean
  fullWidth?: boolean
  disabled?: boolean
  size?: 'small' | 'medium'
  chipVariant?: 'filled' | 'outlined'
  chipColor?: ChipProps['color']
  sx?: SxProps<Theme>
}

export const AutoCompleteSingle: React.FC<AutoCompleteSingleProps> = ({
  value = '',
  onChange,
  label,
  placeholder = 'Type and press Enter...',
  helperText,
  error = false,
  fullWidth = true,
  disabled = false,
  size = 'medium',
  chipVariant = 'outlined',
  chipColor = 'default',
  sx,
}) => {
  const [inputValue, setInputValue] = useState('')

  const addValue = () => {
    const nextValue = inputValue.trim()

    if (!nextValue) return

    onChange(nextValue)
    setInputValue('')
  }

  const removeValue = () => {
    onChange('')
    setInputValue('')
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      addValue()
    }

    if (event.key === 'Backspace' && !inputValue && value) {
      removeValue()
    }
  }

  return (
    <TextField
      label={label}
      onChange={(event) => {
        if (value) {
          setInputValue('')
          return
        }
        setInputValue(event.target.value)
      }}
      onKeyDown={handleKeyDown}
      value={value ? '' : inputValue}
      placeholder={value ? '' : placeholder}
      helperText={helperText}
      error={error}
      size={size}
      fullWidth={fullWidth}
      disabled={disabled}
      slotProps={{
        input: {
          startAdornment: value ? (
            <Chip
              label={value}
              variant={chipVariant}
              color={chipColor}
              size={size === 'small' ? 'small' : 'medium'}
              deleteIcon={<ClearIcon />}
              disabled={disabled}
              onDelete={removeValue}
            />
          ) : undefined,
        },
      }}
      sx={[
        {
          '& .MuiOutlinedInput-root': {
            p: size === 'small' ? 0.5 : 1,
            gap: 0.5,
            minHeight: size === 'small' ? 40 : 56,
            boxSizing: 'border-box',
            alignItems: 'center',
            flexWrap: 'nowrap',
          },
          '& .MuiInputBase-input': {
            padding: '0 4px 0 6px',
            height: 'auto',
            minWidth: '80px',
          },
          '& .MuiInputAdornment-root': {
            margin: 0,
          },
          '& .MuiChip-root': {
            height: size === 'small' ? 24 : 32,
            margin: 0,
          },
        },
        ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
      ]}
    />
  )
}
