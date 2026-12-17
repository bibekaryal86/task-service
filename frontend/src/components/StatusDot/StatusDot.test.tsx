import { render } from '@testing-library/react'
import { describe, it, expect } from 'vitest'

import { StatusDot } from './StatusDot'

describe('StatusDot', () => {
  it('renders a span', () => {
    const { container } = render(<StatusDot color='red' />)
    const dot = container.firstChild as HTMLElement
    expect(dot.tagName).toBe('SPAN')
  })

  it('uses size 8 by default', () => {
    const { container } = render(<StatusDot color='red' />)
    const dot = container.firstChild as HTMLElement
    expect(dot).toHaveStyle({ width: '8px', height: '8px' })
  })

  it('respects the size prop', () => {
    const { container } = render(<StatusDot color='red' size={16} />)
    const dot = container.firstChild as HTMLElement
    expect(dot).toHaveStyle({ width: '16px', height: '16px' })
  })

  it('is circular', () => {
    const { container } = render(<StatusDot color='red' />)
    const dot = container.firstChild as HTMLElement
    expect(dot).toHaveStyle({ borderRadius: '50%' })
  })

  it('applies the color as background', () => {
    const { container } = render(<StatusDot color='#ff0000' />)
    const dot = container.firstChild as HTMLElement
    expect(window.getComputedStyle(dot).backgroundColor).toBe('rgb(255, 0, 0)')
  })

  it('does not shrink in flex layouts', () => {
    const { container } = render(<StatusDot color='red' />)
    const dot = container.firstChild as HTMLElement
    expect(dot).toHaveStyle({ flexShrink: '0' })
  })
})
