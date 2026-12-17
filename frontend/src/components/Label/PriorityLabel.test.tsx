import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'

import { PriorityLabel } from './PriorityLabel'

describe('PriorityLabel', () => {
  it('renders capitalized high priority', () => {
    render(<PriorityLabel priority='high' />)
    expect(screen.getByText('High')).toBeInTheDocument()
  })

  it('renders capitalized medium priority', () => {
    render(<PriorityLabel priority='medium' />)
    expect(screen.getByText('Medium')).toBeInTheDocument()
  })

  it('renders capitalized low priority', () => {
    render(<PriorityLabel priority='low' />)
    expect(screen.getByText('Low')).toBeInTheDocument()
  })

  it('capitalizes unknown priorities', () => {
    render(<PriorityLabel priority='urgent' />)
    expect(screen.getByText('Urgent')).toBeInTheDocument()
  })

  it('renders a dot icon', () => {
    const { container } = render(<PriorityLabel priority='high' />)
    expect(container.querySelector('svg')).toBeInTheDocument()
  })

  it('renders only one label', () => {
    render(<PriorityLabel priority='high' />)
    expect(screen.getAllByText('High')).toHaveLength(1)
  })
})
