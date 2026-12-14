import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'

import { PageLayout } from './PageLayout'

describe('PageLayout', () => {
  it('renders children', () => {
    render(
      <PageLayout>
        <p>Page content</p>
      </PageLayout>,
    )
    expect(screen.getByText('Page content')).toBeInTheDocument()
  })

  it('renders multiple children', () => {
    render(
      <PageLayout>
        <h1>Title</h1>
        <p>Body</p>
      </PageLayout>,
    )
    expect(screen.getByText('Title')).toBeInTheDocument()
    expect(screen.getByText('Body')).toBeInTheDocument()
  })

  it('uses lg maxWidth by default', () => {
    const { container } = render(
      <PageLayout>
        <p>Hi</p>
      </PageLayout>,
    )
    expect(container.querySelector('.MuiContainer-maxWidthLg')).toBeInTheDocument()
  })

  it('respects maxWidth prop', () => {
    const { container } = render(
      <PageLayout maxWidth='sm'>
        <p>Hi</p>
      </PageLayout>,
    )
    expect(container.querySelector('.MuiContainer-maxWidthSm')).toBeInTheDocument()
    expect(container.querySelector('.MuiContainer-maxWidthLg')).not.toBeInTheDocument()
  })

  it('renders Paper with elevation 3 by default', () => {
    const { container } = render(
      <PageLayout>
        <p>Hi</p>
      </PageLayout>,
    )
    expect(container.querySelector('.MuiPaper-elevation3')).toBeInTheDocument()
  })

  it('forwards paperProps to Paper', () => {
    const { container } = render(
      <PageLayout paperProps={{ id: 'paper' }}>
        <p>Hi</p>
      </PageLayout>,
    )
    expect(container.querySelector('#paper')).toBeInTheDocument()
  })

  it('allows overriding Paper elevation via paperProps', () => {
    const { container } = render(
      <PageLayout paperProps={{ elevation: 0 }}>
        <p>Hi</p>
      </PageLayout>,
    )
    expect(container.querySelector('.MuiPaper-elevation0')).toBeInTheDocument()
    expect(container.querySelector('.MuiPaper-elevation3')).not.toBeInTheDocument()
  })
})
