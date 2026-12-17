import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'

import { Heading } from './Heading'

describe('Heading', () => {
  it('renders string children', () => {
    render(<Heading>Tasks</Heading>)
    expect(screen.getByText('Tasks')).toBeInTheDocument()
  })

  it('renders as an h3', () => {
    render(<Heading>Tasks</Heading>)
    expect(screen.getByRole('heading', { level: 3, name: 'Tasks' })).toBeInTheDocument()
  })

  it('renders number children', () => {
    render(<Heading>{42}</Heading>)
    expect(screen.getByText('42')).toBeInTheDocument()
  })

  it('renders element children', () => {
    render(
      <Heading>
        <span>With icon</span>
      </Heading>,
    )
    expect(screen.getByText('With icon')).toBeInTheDocument()
  })

  it('renders multiple children', () => {
    render(
      <Heading>
        <span>Part one </span>
        <span>Part two</span>
      </Heading>,
    )
    expect(screen.getByText('Part one')).toBeInTheDocument()
    expect(screen.getByText('Part two')).toBeInTheDocument()
  })
})
