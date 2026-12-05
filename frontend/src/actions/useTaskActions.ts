import type {
  TaskCreateRequest,
  TaskInstanceCreateRequest,
  TaskItemCreateRequest,
  TaskItemUpdateRequest,
  TaskUpdateRequest,
} from 'task-service-common'

import {
  useCreateTask,
  useCreateTaskInstance,
  useCreateTaskItem,
  useDeleteTask,
  useDeleteTaskItem,
  useUpdateTask,
  useUpdateTaskItem,
} from '@/queries'

export type TaskActions = ReturnType<typeof useTaskActions>

export const useTaskActions = (notify: (message: string) => void) => {
  const createM = useCreateTask()
  const updateM = useUpdateTask()
  const deleteM = useDeleteTask()
  const addItemM = useCreateTaskItem()
  const updateItemM = useUpdateTaskItem()
  const deleteItemM = useDeleteTaskItem()
  const addInstanceM = useCreateTaskInstance()

  const fail = (e: Error) => notify(e.message)

  const createTask = (request: TaskCreateRequest, onDone?: () => void) =>
    createM.mutate(request, {
      onSuccess: () => {
        notify(`Created “${request.title}”`)
        onDone?.()
      },
      onError: fail,
    })

  const updateTask = (id: string, request: TaskUpdateRequest, onDone?: () => void) =>
    updateM.mutate(
      { id, request },
      {
        onSuccess: () => {
          notify('Task saved')
          onDone?.()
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

  return {
    createTask,
    updateTask,
    deleteTask,
    addItem,
    updateItem,
    deleteItem,
    addInstance,
    pending: {
      create: createM.isPending,
      update: updateM.isPending,
      delete: deleteM.isPending,
      instance: addInstanceM.isPending,
    },
  }
}
