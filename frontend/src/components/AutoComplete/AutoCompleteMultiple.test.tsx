import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

import { AutoCompleteMultiple } from './AutoCompleteMultiple'

const OPTIONS = ['React', 'TypeScript', 'Vitest', 'MUI']

function Controlled({
  value: initialValue = ['React'],
  onChange: onChangeProp,
  ...rest
}: Partial<React.ComponentProps<typeof AutoCompleteMultiple>> = {}) {
  const [value, setValue] = useState<string[]>(initialValue)
  return (
    <AutoCompleteMultiple
      {...rest}
      value={value}
      onChange={(next) => {
        setValue(next)
        onChangeProp?.(next)
      }}
      options={OPTIONS}
      label='Tags'
    />
  )
}

describe('AutoCompleteMultiple', () => {
  let user: ReturnType<typeof userEvent.setup>

  beforeEach(() => {
    user = userEvent.setup()
  })

  it('renders chips for the current value', () => {
    render(<AutoCompleteMultiple value={['React', 'Vitest']} onChange={vi.fn()} options={OPTIONS} label='Tags' />)
    expect(screen.getByText('React')).toBeInTheDocument()
    expect(screen.getByText('Vitest')).toBeInTheDocument()
  })

  it('renders label, placeholder and helper text', () => {
    render(
      <AutoCompleteMultiple
        value={[]}
        onChange={vi.fn()}
        options={OPTIONS}
        label='Tags'
        placeholder='Add tags'
        helperText='Pick at least one'
      />,
    )
    expect(screen.getByLabelText('Tags')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Add tags')).toBeInTheDocument()
    expect(screen.getByText('Pick at least one')).toBeInTheDocument()
  })

  it('shows error state', () => {
    render(
      <AutoCompleteMultiple value={[]} onChange={vi.fn()} options={OPTIONS} label='Tags' error helperText='Required' />,
    )
    expect(screen.getByRole('combobox')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('Required')).toBeInTheDocument()
  })

  it('adds a freeSolo value on Enter', async () => {
    const onChange = vi.fn()
    render(<Controlled value={[]} onChange={onChange} />)
    await user.click(screen.getByRole('combobox'))
    await user.type(screen.getByRole('combobox'), 'NewTag{Enter}')
    expect(onChange).toHaveBeenCalledWith(['NewTag'])
    expect(screen.getByText('NewTag')).toBeInTheDocument()
  })

  it('selects an option from the dropdown', async () => {
    const onChange = vi.fn()
    render(<Controlled value={[]} onChange={onChange} />)
    await user.click(screen.getByRole('combobox'))
    await user.type(screen.getByRole('combobox'), 'Vit')
    const option = await screen.findByRole('option', { name: 'Vitest' })
    await user.click(option)
    expect(onChange).toHaveBeenCalledWith(['Vitest'])
  })

  it('calls onInputChange when typing', async () => {
    const onInputChange = vi.fn()
    render(<Controlled value={[]} onInputChange={onInputChange} />)
    await user.click(screen.getByRole('combobox'))
    await user.type(screen.getByRole('combobox'), 'Re')
    expect(onInputChange).toHaveBeenLastCalledWith('Re')
  })

  it('removes a chip via its delete icon', async () => {
    const onChange = vi.fn()
    render(<Controlled value={['React', 'Vitest']} onChange={onChange} />)
    const reactChip = screen.getByText('React').closest('.MuiChip-root') as HTMLElement
    const deleteButton = within(reactChip).getByTestId('ClearIcon')
    await user.click(deleteButton)
    expect(onChange).toHaveBeenCalledWith(['Vitest'])
    expect(screen.queryByText('React')).not.toBeInTheDocument()
  })

  it('clears all values with the clear button when not disableClearable', async () => {
    const onChange = vi.fn()
    render(<Controlled value={['React', 'Vitest']} onChange={onChange} />)
    // MUI Autocomplete clear button has aria-label "Clear"
    const clearButton = screen.getByLabelText('Clear')
    await user.click(clearButton)
    expect(onChange).toHaveBeenCalledWith([])
  })

  it('does not show a clear button when disableClearable is true', () => {
    render(
      <AutoCompleteMultiple value={['React']} onChange={vi.fn()} options={OPTIONS} label='Tags' disableClearable />,
    )
    expect(screen.queryByLabelText('Clear')).not.toBeInTheDocument()
  })

  it('disables the input when disabled', () => {
    render(<AutoCompleteMultiple value={['React']} onChange={vi.fn()} options={OPTIONS} label='Tags' disabled />)
    expect(screen.getByRole('combobox')).toBeDisabled()
  })

  it('renders no chips when value is empty', () => {
    render(<AutoCompleteMultiple value={[]} onChange={vi.fn()} options={OPTIONS} label='Tags' />)
    expect(document.querySelector('.MuiChip-root')).not.toBeInTheDocument()
  })
})
