import {
  PAGE_DEFAULT_LIMIT,
  PAGE_MIN_DEFAULT,
  type TaskInstanceDto,
  type TaskInstanceQuery,
  type TaskInstancesQuery,
} from 'task-service-common'

import { type GroupKey, type Groups } from '@/types'
import { dayBounds, getDate } from '@/utils'

export const buildTaskInstanceListParams = (
  dayKey: number,
  page: number = PAGE_MIN_DEFAULT,
  limit: number = PAGE_DEFAULT_LIMIT,
): TaskInstancesQuery => ({
  dueTo: dayBounds(dayKey).nextEnd.toISOString(),
  page: page,
  limit: limit,
})

export const buildTaskInstanceDetailParams = (
  historyPage: number = PAGE_MIN_DEFAULT,
  historyLimit: number = PAGE_DEFAULT_LIMIT,
): TaskInstanceQuery => ({
  includeItems: true,
  includeHistory: true,
  historyPage: historyPage,
  historyLimit: historyLimit,
})

export const groupTaskInstances = (taskInstances: TaskInstanceDto[], dayKey: number, onlyAssignee?: string): Groups => {
  const { today, tomorrow, nextEnd, weekStart, weekEnd } = dayBounds(dayKey)
  const groups: Groups = { over: [], today: [], next: [], done: [] }

  for (const t of taskInstances) {
    if (onlyAssignee && t.assignedTo !== onlyAssignee) continue

    const taskDueDate = getDate(t.dueDate)

    if (t.status === 'completed') {
      if (taskDueDate >= weekStart && taskDueDate < weekEnd) groups.done.push(t)
    } else if (t.status === 'pending') {
      if (taskDueDate < today) groups.over.push(t)
      else if (taskDueDate < tomorrow) groups.today.push(t)
      else if (taskDueDate < nextEnd) groups.next.push(t)
    }
  }

  for (const key of Object.keys(groups) as GroupKey[])
    groups[key].sort((a, b) => +getDate(a.dueDate) - +getDate(b.dueDate))
  return groups
}
