import type {
  NotificationConfigCreateRequest,
  TaskCreateRequest,
  TaskDto,
  TaskInstanceCreateRequest,
  TaskItemCreateRequest,
  TaskItemUpdateRequest,
  TaskUpdateRequest,
} from 'task-service-common'

import {
  useCreateNotificationConfig,
  useCreateTask,
  useCreateTaskInstance,
  useCreateTaskItem,
  useDeleteTask,
  useDeleteTaskItem,
  useUpdateNotificationConfig,
  useUpdateTask,
  useUpdateTaskItem,
} from '@/queries'
import { isSameReminder } from '@/utils'

export type TaskActions = ReturnType<typeof useTaskActions>

export const useTaskActions = (notify: (message: string) => void) => {
  const createM = useCreateTask()
  const updateM = useUpdateTask()
  const deleteM = useDeleteTask()
  const addItemM = useCreateTaskItem()
  const updateItemM = useUpdateTaskItem()
  const deleteItemM = useDeleteTaskItem()
  const addInstanceM = useCreateTaskInstance()
  const addReminderM = useCreateNotificationConfig()
  const updateReminderM = useUpdateNotificationConfig()

  const fail = (e: Error) => notify(e.message)

  const createTask = (request: TaskCreateRequest, onDone?: () => void) =>
    createM.mutate(request, {
      onSuccess: () => {
        notify(`Created “${request.title}”`)
        onDone?.()
      },
      onError: fail,
    })

  const updateTask = (id: string, request: TaskUpdateRequest, onDone?: (saved: TaskDto | undefined) => void) =>
    updateM.mutate(
      { id, request },
      {
        onSuccess: (response) => {
          notify('Task saved')
          onDone?.(response.data[0])
        },
        onError: fail,
      },
    )

  const deleteTask = (id: string, title: string, onDone?: () => void) =>
    deleteM.mutate(id, {
      onSuccess: () => {
        notify(`Deleted “${title}”`)
        onDone?.()
      },
      onError: fail,
    })

  const addItem = (taskId: string, request: TaskItemCreateRequest) =>
    addItemM.mutate({ taskId, request }, { onError: fail })

  const updateItem = (taskId: string, itemId: string, request: TaskItemUpdateRequest) =>
    updateItemM.mutate({ taskId, itemId, request }, { onError: fail })

  const deleteItem = (taskId: string, itemId: string, onDone?: () => void) =>
    deleteItemM.mutate(
      { taskId, itemId },
      {
        onSuccess: () => {
          notify('Item deleted')
          onDone?.()
        },
        onError: fail,
      },
    )

  const addInstance = (request: TaskInstanceCreateRequest, onDone?: () => void) =>
    addInstanceM.mutate(request, {
      onSuccess: () => {
        notify('One-off instance added')
        onDone?.()
      },
      onError: fail,
    })

  /** A removed reminder still exists, switched off. Adding the same one again switches it back on. */
  const addReminder = (task: TaskDto, reminder: Omit<NotificationConfigCreateRequest, 'isActive'>) => {
    const callbacks = { onSuccess: () => notify('Reminder added'), onError: fail }
    const removed = task.notificationConfigs.find((c) => !c.isActive && isSameReminder(c, reminder))

    if (removed) {
      updateReminderM.mutate({ taskId: task.id, configId: removed.id, request: { isActive: true } }, callbacks)
    } else {
      addReminderM.mutate({ taskId: task.id, request: { ...reminder, isActive: true } }, callbacks)
    }
  }

  /** Switches the reminder off. The server refuses to delete one that was ever sent, because its logs refer to it. */
  const removeReminder = (taskId: string, configId: string) =>
    updateReminderM.mutate(
      { taskId, configId, request: { isActive: false } },
      { onSuccess: () => notify('Reminder removed'), onError: fail },
    )

  return {
    createTask,
    updateTask,
    deleteTask,
    addItem,
    updateItem,
    deleteItem,
    addInstance,
    addReminder,
    removeReminder,
    pending: {
      create: createM.isPending,
      update: updateM.isPending,
      delete: deleteM.isPending,
      instance: addInstanceM.isPending,
      reminder: addReminderM.isPending || updateReminderM.isPending,
    },
  }
}
