import { type TaskInstanceDto, type TaskInstanceItemDtoClean, TaskInstanceStatusSchema } from 'task-service-common'

import {
  useCompleteTaskInstance,
  useCompleteTaskInstanceItem,
  useNotifyTaskInstance,
  useReopenTaskInstance,
  useReopenTaskInstanceItem,
  useSkipTaskInstance,
  useUpdateTaskInstance,
} from '@/queries'
import type { Toast } from '@/types'
import { formatDate, toIsoDate } from '@/utils'

const titleOf = (t: TaskInstanceDto) => (t.task?.title ? `“${t.task.title}”` : 'the task')

export type TaskInstanceActions = ReturnType<typeof useTaskInstanceActions>

export const useTaskInstanceActions = (notify: (toast: Toast) => void, me: string, nameOf: (id: string) => string) => {
  const completeM = useCompleteTaskInstance()
  const skipM = useSkipTaskInstance()
  const reopenM = useReopenTaskInstance()
  const updateM = useUpdateTaskInstance()
  const notifyM = useNotifyTaskInstance()
  const completeItemM = useCompleteTaskInstanceItem()
  const reopenItemM = useReopenTaskInstanceItem()

  const fail = (e: Error) => notify({ message: e.message })

  const reopen = (t: TaskInstanceDto) => reopenM.mutate(t.id, { onError: fail })

  const complete = (t: TaskInstanceDto, completeAllItems: boolean) =>
    completeM.mutate(
      { id: t.id, request: { completeAllItems, completedAt: toIsoDate(t.completedAt) } },
      { onSuccess: () => notify({ message: `Completed ${titleOf(t)}`, undo: () => reopen(t) }), onError: fail },
    )

  const skip = (t: TaskInstanceDto) =>
    skipM.mutate(t.id, {
      onSuccess: () => notify({ message: `Skipped ${titleOf(t)}`, undo: () => reopen(t) }),
      onError: fail,
    })

  const reschedule = (t: TaskInstanceDto) => {
    updateM.mutate(
      { id: t.id, request: { dueDate: toIsoDate(t.dueDate) } },
      {
        onSuccess: () => notify({ message: `Rescheduled to ${formatDate(t.dueDate, undefined, true)}` }),
        onError: fail,
      },
    )
  }

  const remind = (t: TaskInstanceDto) =>
    notifyM.mutate(
      { id: t.id, request: {} },
      { onSuccess: () => notify({ message: `Reminder sent to ${nameOf(t.assignedTo)}` }), onError: fail },
    )

  const assign = (t: TaskInstanceDto, assignedTo: string) =>
    updateM.mutate(
      { id: t.id, request: { assignedTo } },
      { onSuccess: () => notify({ message: `Reassigned to ${nameOf(assignedTo)}` }), onError: fail },
    )

  const takeOver = (t: TaskInstanceDto) =>
    updateM.mutate(
      { id: t.id, request: { assignedTo: me } },
      { onSuccess: () => notify({ message: `You took over ${titleOf(t)}` }), onError: fail },
    )

  const saveNotes = (t: TaskInstanceDto, notes: string) =>
    updateM.mutate({ id: t.id, request: { notes } }, { onError: fail })

  const toggleItem = (t: TaskInstanceDto, item: TaskInstanceItemDtoClean) => {
    const vars = { instanceId: t.id, itemId: item.id }

    if (item.isCompleted) {
      reopenItemM.mutate(vars, { onError: fail })
      return
    }

    completeItemM.mutate(vars, {
      onSuccess: () => {
        const wasLast =
          t.status === TaskInstanceStatusSchema.enum.pending &&
          t.taskInstanceItems.every((x) => x.id === item.id || x.isCompleted)
        if (wasLast) notify({ message: `All items done. Completed ${titleOf(t)}`, undo: () => reopen(t) })
      },
      onError: fail,
    })
  }

  return { reopen, complete, skip, reschedule, remind, assign, takeOver, saveNotes, toggleItem }
}
