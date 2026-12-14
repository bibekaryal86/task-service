import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'

import { LogLine } from './LogLine'

describe('LogLine', () => {
  it('renders string children', () => {
    render(<LogLine>Task created</LogLine>)
    expect(screen.getByText('Task created')).toBeInTheDocument()
  })

  it('renders element children', () => {
    render(
      <LogLine>
        <strong>Bold log</strong>
      </LogLine>,
    )
    expect(screen.getByText('Bold log')).toBeInTheDocument()
  })

  it('renders a divider after the text', () => {
    const { container } = render(<LogLine>Some log</LogLine>)
    // MUI Divider renders an <hr>
    expect(container.querySelector('hr')).toBeInTheDocument()
  })

  it('renders multiple log lines independently', () => {
    render(
      <>
        <LogLine>First</LogLine>
        <LogLine>Second</LogLine>
      </>,
    )
    expect(screen.getByText('First')).toBeInTheDocument()
    expect(screen.getByText('Second')).toBeInTheDocument()
  })
})
