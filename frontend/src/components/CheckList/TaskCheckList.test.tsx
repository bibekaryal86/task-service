import { render, screen, fireEvent } from '@testing-library/react'
import type { TaskInstanceDto } from 'task-service-common'
import { describe, it, expect, vi } from 'vitest'

import { TaskCheckList } from './TaskCheckList'

function makeTask(overrides: Partial<TaskInstanceDto> = {}): TaskInstanceDto {
  return {
    id: 'task-1',
    taskInstanceItems: [
      { id: 'item-1', title: 'Write tests', isCompleted: false },
      { id: 'item-2', title: 'Run tests', isCompleted: true },
      { id: 'item-3', title: 'Fix failures', isCompleted: false },
    ],
    ...overrides,
  } as unknown as TaskInstanceDto
}

describe('TaskCheckList', () => {
  it('renders every checklist item by title', () => {
    render(<TaskCheckList taskInstance={makeTask()} canComplete onToggle={vi.fn()} />)
    expect(screen.getByText('Write tests')).toBeInTheDocument()
    expect(screen.getByText('Run tests')).toBeInTheDocument()
    expect(screen.getByText('Fix failures')).toBeInTheDocument()
  })

  it('reflects isCompleted as checked state', () => {
    render(<TaskCheckList taskInstance={makeTask()} canComplete onToggle={vi.fn()} />)
    const checkboxes = screen.getAllByRole('checkbox')
    expect(checkboxes).toHaveLength(3)
    expect(checkboxes[0]).not.toBeChecked()
    expect(checkboxes[1]).toBeChecked()
    expect(checkboxes[2]).not.toBeChecked()
  })

  it('calls onToggle with taskInstance and item when a checkbox is clicked', () => {
    const onToggle = vi.fn()
    const task = makeTask()
    render(<TaskCheckList taskInstance={task} canComplete onToggle={onToggle} />)

    fireEvent.click(screen.getByLabelText('Write tests'))
    expect(onToggle).toHaveBeenCalledTimes(1)
    expect(onToggle).toHaveBeenCalledWith(task, task.taskInstanceItems[0])

    fireEvent.click(screen.getByLabelText('Run tests'))
    expect(onToggle).toHaveBeenCalledTimes(2)
    expect(onToggle).toHaveBeenCalledWith(task, task.taskInstanceItems[1])
  })

  it('disables all checkboxes when canComplete is false', () => {
    render(<TaskCheckList taskInstance={makeTask()} canComplete={false} onToggle={vi.fn()} />)
    for (const checkbox of screen.getAllByRole('checkbox')) {
      expect(checkbox).toBeDisabled()
    }
  })

  it('enables all checkboxes when canComplete is true', () => {
    render(<TaskCheckList taskInstance={makeTask()} canComplete onToggle={vi.fn()} />)
    for (const checkbox of screen.getAllByRole('checkbox')) {
      expect(checkbox).toBeEnabled()
    }
  })

  it('renders nothing when there are no items', () => {
    const task = makeTask({ taskInstanceItems: [] })
    const { container } = render(<TaskCheckList taskInstance={task} canComplete onToggle={vi.fn()} />)
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(container.textContent).toBe('')
  })

  it('does not allow toggling when canComplete is false', () => {
    render(<TaskCheckList taskInstance={makeTask()} canComplete={false} onToggle={vi.fn()} />)
    const checkbox = screen.getByRole('checkbox', { name: 'Write tests' })
    expect(checkbox).toBeDisabled()
  })
})
