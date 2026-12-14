import { render, screen, fireEvent, act } from '@testing-library/react'
import { useState } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

import { AutoComplete } from './AutoComplete'

const DATA = ['Apple', 'Banana', 'Apricot', 'Orange', 'Grape']

function Controlled({ initial = '', dataList = DATA }: { initial?: string; dataList?: string[] }) {
  const [value, setValue] = useState(initial)
  return <AutoComplete value={value} onChange={setValue} dataList={dataList} label='Fruit' />
}

describe('AutoComplete', () => {
  beforeEach(() => {
    vi.useRealTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('renders label, value and default placeholder', () => {
    render(<AutoComplete value='App' onChange={vi.fn()} dataList={DATA} label='Fruit' />)
    expect(screen.getByLabelText('Fruit')).toHaveValue('App')
    expect(screen.getByPlaceholderText('Type to search...')).toBeInTheDocument()
  })

  it('renders a custom placeholder', () => {
    render(<AutoComplete value='' onChange={vi.fn()} dataList={DATA} label='Fruit' placeholder='Pick one' />)
    expect(screen.getByPlaceholderText('Pick one')).toBeInTheDocument()
  })

  it('calls onChange when typing', () => {
    const onChange = vi.fn()
    render(<AutoComplete value='' onChange={onChange} dataList={DATA} label='Fruit' />)
    fireEvent.change(screen.getByLabelText('Fruit'), { target: { value: 'ap' } })
    expect(onChange).toHaveBeenCalledWith('ap')
  })

  it('shows the dropdown on typing and filters case-insensitively', () => {
    render(<Controlled initial='' />)
    fireEvent.change(screen.getByLabelText('Fruit'), { target: { value: 'ap' } })
    expect(screen.getByText('Apple')).toBeInTheDocument()
    expect(screen.getByText('Apricot')).toBeInTheDocument()
    expect(screen.getByText('Grape')).toBeInTheDocument()
    expect(screen.queryByText('Banana')).not.toBeInTheDocument()
    expect(screen.queryByText('Orange')).not.toBeInTheDocument()
  })

  it('shows all options when value is empty and dropdown is opened by typing', () => {
    render(<Controlled initial='' />)
    const input = screen.getByLabelText('Fruit')
    // fireEvent.change with the same value ('') is not a change, so React
    // never calls onChange and setShowDropdown(true) never runs.
    // Type then clear, so there is a real change back to ''.
    fireEvent.change(input, { target: { value: 'a' } })
    fireEvent.change(input, { target: { value: '' } })
    for (const item of DATA) {
      expect(screen.getByText(item)).toBeInTheDocument()
    }
  })

  it('shows dropdown on focus when there is already a value', () => {
    render(<Controlled initial='Ap' />)
    fireEvent.focus(screen.getByLabelText('Fruit'))
    expect(screen.getByText('Apple')).toBeInTheDocument()
    expect(screen.getByText('Apricot')).toBeInTheDocument()
  })

  it('does not show dropdown on focus when value is empty', () => {
    render(<Controlled initial='' />)
    fireEvent.focus(screen.getByLabelText('Fruit'))
    expect(screen.queryByText('Apple')).not.toBeInTheDocument()
  })

  it('selecting an item calls onChange with that item and closes the dropdown', () => {
    render(<Controlled initial='' />)
    fireEvent.change(screen.getByLabelText('Fruit'), { target: { value: 'ap' } })
    fireEvent.click(screen.getByText('Apple'))
    expect(screen.getByLabelText('Fruit')).toHaveValue('Apple')
    expect(screen.queryByText('Apricot')).not.toBeInTheDocument()
  })

  it('does not show dropdown when the filter matches nothing', () => {
    render(<Controlled initial='' />)
    fireEvent.change(screen.getByLabelText('Fruit'), { target: { value: 'zzz' } })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    for (const item of DATA) {
      expect(screen.queryByText(item)).not.toBeInTheDocument()
    }
  })

  it('hides dropdown 200ms after blur', async () => {
    vi.useFakeTimers()
    render(<Controlled initial='' />)
    fireEvent.change(screen.getByLabelText('Fruit'), { target: { value: 'ap' } })
    expect(screen.getByText('Apple')).toBeInTheDocument()

    fireEvent.blur(screen.getByLabelText('Fruit'))
    // Still visible before the timeout
    expect(screen.getByText('Apple')).toBeInTheDocument()

    await act(async () => {
      vi.advanceTimersByTime(200)
    })
    expect(screen.queryByText('Apple')).not.toBeInTheDocument()
  })

  it('renders nothing extra when dataList is empty', () => {
    render(<Controlled initial='' dataList={[]} />)
    fireEvent.change(screen.getByLabelText('Fruit'), { target: { value: 'a' } })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })
})
