import { render, screen } from '@testing-library/react'
import type { AuditLogDto } from 'task-service-common'
import { describe, it, expect, vi } from 'vitest'

import { AuditLogsTable } from './AuditLogsTable'

vi.mock('@/components', () => ({
  DateText: ({ value }: { value: string }) => <span>{value}</span>,
}))

function makeLog(overrides: Partial<AuditLogDto> = {}): AuditLogDto {
  return {
    id: 'log-1',
    action: 'UPDATE',
    changedAt: '2024-01-15T10:00:00.000Z',
    changedByUser: 'Ada Lovelace',
    oldData: { title: 'Old title' },
    newData: { title: 'New title' },
    ...overrides,
  } as unknown as AuditLogDto
}

describe('AuditLogsTable', () => {
  it('renders table headers', () => {
    render(<AuditLogsTable auditLogs={[]} />)
    expect(screen.getByText('Action')).toBeInTheDocument()
    expect(screen.getByText('Date')).toBeInTheDocument()
    expect(screen.getByText('User')).toBeInTheDocument()
    expect(screen.getByText('Old Data')).toBeInTheDocument()
    expect(screen.getByText('New Data')).toBeInTheDocument()
  })

  it('renders one row per audit log', () => {
    render(<AuditLogsTable auditLogs={[makeLog(), makeLog({ id: 'log-2', action: 'INSERT' })]} />)
    expect(screen.getByText('UPDATE')).toBeInTheDocument()
    expect(screen.getByText('INSERT')).toBeInTheDocument()
    // 1 header row + 2 body rows
    expect(screen.getAllByRole('row')).toHaveLength(3)
  })

  it('renders action, user and date for a log', () => {
    render(<AuditLogsTable auditLogs={[makeLog()]} />)
    expect(screen.getByText('UPDATE')).toBeInTheDocument()
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.getByText('2024-01-15T10:00:00.000Z')).toBeInTheDocument()
  })

  it('renders old and new data as JSON', () => {
    render(<AuditLogsTable auditLogs={[makeLog()]} />)
    expect(screen.getByText(JSON.stringify({ title: 'Old title' }))).toBeInTheDocument()
    expect(screen.getByText(JSON.stringify({ title: 'New title' }))).toBeInTheDocument()
  })

  it('renders no body rows when auditLogs is empty', () => {
    render(<AuditLogsTable auditLogs={[]} />)
    // Only the header row
    expect(screen.getAllByRole('row')).toHaveLength(1)
  })

  it('renders a table element', () => {
    const { container } = render(<AuditLogsTable auditLogs={[makeLog()]} />)
    expect(container.querySelector('table')).toBeInTheDocument()
  })
})
