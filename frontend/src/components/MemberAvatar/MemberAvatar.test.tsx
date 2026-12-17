import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'

import { MemberAvatar } from './MemberAvatar'

vi.mock('@/contexts', () => {
  const members: Record<string, { member: { name: string }; color: string }> = {
    'member-1': { member: { name: 'Ada Lovelace' }, color: '#123456' },
    'member-2': { member: { name: 'Bob' }, color: '#654321' },
  }
  return {
    useMembers: () => ({
      getMember: (id: string) => members[id] ?? { member: { name: 'Unknown' }, color: '#000000' },
    }),
  }
})

describe('MemberAvatar', () => {
  it('renders the first letter of the member name', () => {
    render(<MemberAvatar id='member-1' />)
    expect(screen.getByText('A')).toBeInTheDocument()
  })

  it('renders the full name by default', () => {
    render(<MemberAvatar id='member-1' />)
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
  })

  it('hides the name when includeName is false', () => {
    render(<MemberAvatar id='member-1' includeName={false} />)
    expect(screen.getByText('A')).toBeInTheDocument()
    expect(screen.queryByText('Ada Lovelace')).not.toBeInTheDocument()
  })

  it('shows the name when includeName is true', () => {
    render(<MemberAvatar id='member-1' includeName />)
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
  })

  it('renders a different member for a different id', () => {
    render(<MemberAvatar id='member-2' />)
    expect(screen.getByText('B')).toBeInTheDocument()
    expect(screen.getByText('Bob')).toBeInTheDocument()
    expect(screen.queryByText('Ada Lovelace')).not.toBeInTheDocument()
  })

  it('renders an Avatar element', () => {
    const { container } = render(<MemberAvatar id='member-1' />)
    expect(container.querySelector('.MuiAvatar-root')).toBeInTheDocument()
  })

  it('accepts a custom size without crashing', () => {
    render(<MemberAvatar id='member-1' size={40} />)
    expect(screen.getByText('A')).toBeInTheDocument()
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
  })
})
