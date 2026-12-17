import { render, screen, within, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

import { AutoCompleteSingle } from './AutoCompleteSingle'

function Controlled({
  value: initialValue = '',
  onChange: onChangeProp,
  ...rest
}: Partial<React.ComponentProps<typeof AutoCompleteSingle>> = {}) {
  const [value, setValue] = useState(initialValue)
  return (
    <AutoCompleteSingle
      {...rest}
      value={value}
      onChange={(next) => {
        setValue(next)
        onChangeProp?.(next)
      }}
      label='Tag'
    />
  )
}

describe('AutoCompleteSingle', () => {
  let user: ReturnType<typeof userEvent.setup>

  beforeEach(() => {
    user = userEvent.setup()
  })

  it('renders label and default placeholder when empty', () => {
    render(<AutoCompleteSingle value='' onChange={vi.fn()} label='Tag' />)
    expect(screen.getByLabelText('Tag')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Type and press Enter...')).toBeInTheDocument()
  })

  it('renders a custom placeholder', () => {
    render(<AutoCompleteSingle value='' onChange={vi.fn()} label='Tag' placeholder='Add one' />)
    expect(screen.getByPlaceholderText('Add one')).toBeInTheDocument()
  })

  it('renders a chip when value is set and hides the placeholder', () => {
    render(<AutoCompleteSingle value='React' onChange={vi.fn()} label='Tag' />)
    expect(screen.getByText('React')).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Type and press Enter...')).not.toBeInTheDocument()
    // When a value is set the input itself is rendered empty
    expect(screen.getByLabelText('Tag')).toHaveValue('')
  })

  it('adds a value on Enter and clears the input', async () => {
    const onChange = vi.fn()
    render(<Controlled value='' onChange={onChange} />)
    const input = screen.getByLabelText('Tag')
    await user.type(input, 'React{Enter}')
    expect(onChange).toHaveBeenCalledWith('React')
    expect(screen.getByText('React')).toBeInTheDocument()
  })

  it('trims whitespace before adding', async () => {
    const onChange = vi.fn()
    render(<Controlled value='' onChange={onChange} />)
    await user.type(screen.getByLabelText('Tag'), '  Vitest  {Enter}')
    expect(onChange).toHaveBeenCalledWith('Vitest')
  })

  it('does nothing on Enter when input is blank / whitespace only', async () => {
    const onChange = vi.fn()
    render(<Controlled value='' onChange={onChange} />)
    await user.type(screen.getByLabelText('Tag'), '   {Enter}')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('removes the value via chip delete icon', async () => {
    const onChange = vi.fn()
    render(<Controlled value='React' onChange={onChange} />)
    const chip = screen.getByText('React').closest('.MuiChip-root') as HTMLElement
    await user.click(within(chip).getByTestId('ClearIcon'))
    expect(onChange).toHaveBeenCalledWith('')
    expect(screen.queryByText('React')).not.toBeInTheDocument()
  })

  it('removes the value with Backspace when input is empty and a value exists', () => {
    const onChange = vi.fn()
    render(<AutoCompleteSingle value='React' onChange={onChange} label='Tag' />)
    fireEvent.keyDown(screen.getByLabelText('Tag'), { key: 'Backspace' })
    expect(onChange).toHaveBeenCalledWith('')
  })

  it('does not remove on Backspace when the input has text', () => {
    const onChange = vi.fn()
    render(<Controlled value='' onChange={onChange} />)
    const input = screen.getByLabelText('Tag')
    fireEvent.change(input, { target: { value: 'abc' } })
    fireEvent.keyDown(input, { key: 'Backspace' })
    expect(onChange).not.toHaveBeenCalledWith('')
  })

  it('blocks typing a new value while one is already set', () => {
    const onChange = vi.fn()
    render(<AutoCompleteSingle value='React' onChange={onChange} label='Tag' />)
    const input = screen.getByLabelText('Tag')
    fireEvent.change(input, { target: { value: 'x' } })
    // Input stays empty because value is set, onChange is not called for typing
    expect(input).toHaveValue('')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('renders helperText and error', () => {
    render(<AutoCompleteSingle value='' onChange={vi.fn()} label='Tag' helperText='Required' error />)
    expect(screen.getByText('Required')).toBeInTheDocument()
    expect(screen.getByLabelText('Tag')).toHaveAttribute('aria-invalid', 'true')
  })

  it('respects disabled', () => {
    render(<AutoCompleteSingle value='React' onChange={vi.fn()} label='Tag' disabled />)
    expect(screen.getByLabelText('Tag')).toBeDisabled()
  })
})
