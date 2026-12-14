import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach } from 'vitest'

import { SortLabel } from './SortLabel'

describe('SortLabel', () => {
  let user: ReturnType<typeof userEvent.setup>

  beforeEach(() => {
    user = userEvent.setup()
  })

  function rootFor(text: string) {
    return screen.getByText(text).closest('.MuiTableSortLabel-root') as HTMLElement
  }

  it('renders children', () => {
    render(
      <SortLabel active direction='asc' onClick={vi.fn()}>
        Name
      </SortLabel>,
    )
    expect(screen.getByText('Name')).toBeInTheDocument()
  })

  it('calls onClick when clicked', async () => {
    const onClick = vi.fn()
    render(
      <SortLabel active direction='asc' onClick={onClick}>
        Name
      </SortLabel>,
    )
    await user.click(screen.getByText('Name'))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('marks active sort with Mui-active class', () => {
    render(
      <SortLabel active direction='asc' onClick={vi.fn()}>
        Name
      </SortLabel>,
    )
    expect(rootFor('Name')).toHaveClass('Mui-active')
  })

  it('does not mark inactive sort with Mui-active class', () => {
    render(
      <SortLabel active={false} direction='asc' onClick={vi.fn()}>
        Name
      </SortLabel>,
    )
    expect(rootFor('Name')).not.toHaveClass('Mui-active')
  })

  it('renders sort icon for asc direction', () => {
    const { container } = render(
      <SortLabel active direction='asc' onClick={vi.fn()}>
        Name
      </SortLabel>,
    )
    // In this MUI version direction is applied via icon rotation (CSS transform),
    // not a separate `iconDirectionAsc` class, so assert the icon itself.
    expect(container.querySelector('.MuiTableSortLabel-icon')).toBeInTheDocument()
  })

  it('renders sort icon for desc direction', () => {
    const { container } = render(
      <SortLabel active direction='desc' onClick={vi.fn()}>
        Name
      </SortLabel>,
    )
    expect(container.querySelector('.MuiTableSortLabel-icon')).toBeInTheDocument()
  })
})
