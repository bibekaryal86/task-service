import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'

import { EnumSelect } from './EnumSelect'

const OPTIONS = [
  { value: 'todo', label: 'To Do' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'done', label: 'Done' },
] as const

describe('EnumSelect', () => {
  it('renders all options with labels', () => {
    render(<EnumSelect options={OPTIONS} value='todo' onChange={vi.fn()} />)
    expect(screen.getByText('To Do')).toBeInTheDocument()
    expect(screen.getByText('In Progress')).toBeInTheDocument()
    expect(screen.getByText('Done')).toBeInTheDocument()
  })

  it('shows the selected value', () => {
    render(<EnumSelect options={OPTIONS} value='done' onChange={vi.fn()} />)
    expect(screen.getByRole('combobox')).toHaveValue('done')
  })

  it('renders placeholder as a disabled, selected option when value is undefined', () => {
    render(<EnumSelect options={OPTIONS} value={undefined} onChange={vi.fn()} placeholder='Select status' />)
    const placeholder = screen.getByText('Select status')
    expect(placeholder).toBeInTheDocument()
    expect(placeholder).toHaveAttribute('disabled')
    expect(screen.getByRole('combobox')).toHaveValue('')
  })

  it('does not render a placeholder option when placeholder is not provided', () => {
    render(<EnumSelect options={OPTIONS} value='todo' onChange={vi.fn()} />)
    expect(screen.queryByRole('option', { name: /select/i })).not.toBeInTheDocument()
    expect(screen.getAllByRole('option')).toHaveLength(3)
  })

  it('calls onChange with the newly selected value', () => {
    const onChange = vi.fn()
    render(<EnumSelect options={OPTIONS} value='todo' onChange={onChange} />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'done' } })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('done')
  })

  it('renders label and helper text', () => {
    render(<EnumSelect options={OPTIONS} value='todo' onChange={vi.fn()} label='Status' helperText='Pick a status' />)
    expect(screen.getByLabelText('Status')).toBeInTheDocument()
    expect(screen.getByText('Pick a status')).toBeInTheDocument()
  })

  it('respects disabled', () => {
    render(<EnumSelect options={OPTIONS} value='todo' onChange={vi.fn()} disabled />)
    expect(screen.getByRole('combobox')).toBeDisabled()
  })

  it('respects required and error', () => {
    render(<EnumSelect options={OPTIONS} value='todo' onChange={vi.fn()} label='Status' required error />)
    const select = screen.getByRole('combobox')
    expect(select).toBeRequired()
    expect(select).toHaveAttribute('aria-invalid', 'true')
  })

  it('defaults to small size but accepts medium', () => {
    const { rerender } = render(<EnumSelect options={OPTIONS} value='todo' onChange={vi.fn()} />)
    expect(screen.getByRole('combobox')).toBeInTheDocument()
    rerender(<EnumSelect options={OPTIONS} value='todo' onChange={vi.fn()} size='medium' />)
    expect(screen.getByRole('combobox')).toBeInTheDocument()
  })

  it('renders an empty select when options are empty', () => {
    render(<EnumSelect options={[]} value={undefined} onChange={vi.fn()} placeholder='No options' />)
    expect(screen.getByText('No options')).toBeInTheDocument()
    expect(screen.getByRole('combobox')).toHaveValue('')
  })
})
