import { ToggleButton } from '@mui/material'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

import { ToggleGroupLabel } from './ToggleGroupLabel'

describe('ToggleGroupLabel', () => {
  let user: ReturnType<typeof userEvent.setup>

  beforeEach(() => {
    user = userEvent.setup()
  })

  it('renders label as a legend', () => {
    const { container } = render(
      <ToggleGroupLabel label='View' value='list'>
        <ToggleButton value='list'>List</ToggleButton>
        <ToggleButton value='grid'>Grid</ToggleButton>
      </ToggleGroupLabel>,
    )
    expect(container.querySelector('legend')).toHaveTextContent('View')
  })

  it('renders children as toggle buttons', () => {
    render(
      <ToggleGroupLabel label='View' value='list'>
        <ToggleButton value='list'>List</ToggleButton>
        <ToggleButton value='grid'>Grid</ToggleButton>
      </ToggleGroupLabel>,
    )
    expect(screen.getByRole('button', { name: 'List' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Grid' })).toBeInTheDocument()
  })

  it('marks the selected value as pressed', () => {
    render(
      <ToggleGroupLabel label='View' value='grid'>
        <ToggleButton value='list'>List</ToggleButton>
        <ToggleButton value='grid'>Grid</ToggleButton>
      </ToggleGroupLabel>,
    )
    expect(screen.getByRole('button', { name: 'Grid' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('calls onChange with the new value when clicking a button', async () => {
    const onChange = vi.fn()
    render(
      <ToggleGroupLabel label='View' value='list' onChange={onChange}>
        <ToggleButton value='list'>List</ToggleButton>
        <ToggleButton value='grid'>Grid</ToggleButton>
      </ToggleGroupLabel>,
    )
    await user.click(screen.getByRole('button', { name: 'Grid' }))
    expect(onChange).toHaveBeenCalled()
    expect(onChange).toHaveBeenCalledWith(expect.anything(), 'grid')
  })

  it('updates selection in a controlled wrapper', async () => {
    function Controlled() {
      const [value, setValue] = useState<string | null>('list')
      return (
        <ToggleGroupLabel label='View' value={value} onChange={(_, next) => setValue(next)}>
          <ToggleButton value='list'>List</ToggleButton>
          <ToggleButton value='grid'>Grid</ToggleButton>
        </ToggleGroupLabel>
      )
    }
    render(<Controlled />)
    await user.click(screen.getByRole('button', { name: 'Grid' }))
    expect(screen.getByRole('button', { name: 'Grid' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('disables all buttons when disabled', () => {
    render(
      <ToggleGroupLabel label='View' value='list' disabled>
        <ToggleButton value='list'>List</ToggleButton>
        <ToggleButton value='grid'>Grid</ToggleButton>
      </ToggleGroupLabel>,
    )
    expect(screen.getByRole('button', { name: 'List' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Grid' })).toBeDisabled()
  })

  it('renders with no value selected', () => {
    render(
      <ToggleGroupLabel label='View' value={null}>
        <ToggleButton value='list'>List</ToggleButton>
        <ToggleButton value='grid'>Grid</ToggleButton>
      </ToggleGroupLabel>,
    )
    expect(screen.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Grid' })).toHaveAttribute('aria-pressed', 'false')
  })
})
