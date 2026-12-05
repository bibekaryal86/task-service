const superuser = {
  all: 'TASKSVC_PERMISSION_SUPERUSER',
} as const

const members = {
  create: 'TASKSVC_MEMBER_CREATE',
  read: 'TASKSVC_MEMBER_READ',
  update: 'TASKSVC_MEMBER_UPDATE',
  delete: 'TASKSVC_MEMBER_DELETE',
  softDelete: 'TASKSVC_MEMBER_SOFTDELETE',
  restore: 'TASKSVC_MEMBER_RESTORE',
  audit: 'TASKSVC_MEMBER_AUDIT_READ',
} as const

const tasks = {
  create: 'TASKSVC_TASK_CREATE',
  read: 'TASKSVC_TASK_READ',
  update: 'TASKSVC_TASK_UPDATE',
  delete: 'TASKSVC_TASK_DELETE',
  softDelete: 'TASKSVC_TASK_SOFTDELETE',
  restore: 'TASKSVC_TASK_RESTORE',
  audit: 'TASKSVC_TASK_AUDIT_READ',
} as const

const taskInstances = {
  create: 'TASKSVC_TASK_INSTANCE_CREATE',
  read: 'TASKSVC_TASK_INSTANCE_READ',
  update: 'TASKSVC_TASK_INSTANCE_UPDATE',
  complete: 'TASKSVC_TASK_INSTANCE_COMPLETE',
  skip: 'TASKSVC_TASK_INSTANCE_SKIP',
  reopen: 'TASKSVC_TASK_INSTANCE_REOPEN',
  notify: 'TASKSVC_TASK_INSTANCE_NOTIFY',
  delete: 'TASKSVC_TASK_INSTANCE_DELETE',
  softDelete: 'TASKSVC_TASK_INSTANCE_SOFTDELETE',
  restore: 'TASKSVC_TASK_INSTANCE_RESTORE',
  audit: 'TASKSVC_TASK_INSTANCE_AUDIT_READ',
} as const

const taskItems = {
  create: 'TASKSVC_TASK_ITEM_CREATE',
  read: 'TASKSVC_TASK_ITEM_READ',
  update: 'TASKSVC_TASK_ITEM_UPDATE',
  delete: 'TASKSVC_TASK_ITEM_DELETE',
  softDelete: 'TASKSVC_TASK_ITEM_SOFTDELETE',
  restore: 'TASKSVC_TASK_ITEM_RESTORE',
  audit: 'TASKSVC_TASK_ITEM_AUDIT_READ',
} as const

const taskInstanceItems = {
  create: 'TASKSVC_TASK_INSTANCE_ITEM_CREATE',
  read: 'TASKSVC_TASK_INSTANCE_ITEM_READ',
  update: 'TASKSVC_TASK_INSTANCE_ITEM_UPDATE',
  complete: 'TASKSVC_TASK_INSTANCE_ITEM_COMPLETE',
  reopen: 'TASKSVC_TASK_INSTANCE_ITEM_REOPEN',
  delete: 'TASKSVC_TASK_INSTANCE_ITEM_DELETE',
  softDelete: 'TASKSVC_TASK_INSTANCE_ITEM_SOFTDELETE',
  restore: 'TASKSVC_TASK_INSTANCE_ITEM_RESTORE',
  audit: 'TASKSVC_TASK_INSTANCE_ITEM_AUDIT_READ',
} as const

const notificationConfigs = {
  create: 'TASKSVC_NOTIFICATION_CONFIG_CREATE',
  read: 'TASKSVC_NOTIFICATION_CONFIG_READ',
  update: 'TASKSVC_NOTIFICATION_CONFIG_UPDATE',
  delete: 'TASKSVC_NOTIFICATION_CONFIG_DELETE',
  softDelete: 'TASKSVC_NOTIFICATION_CONFIG_SOFTDELETE',
  restore: 'TASKSVC_NOTIFICATION_CONFIG_RESTORE',
  audit: 'TASKSVC_NOTIFICATION_CONFIG_AUDIT_READ',
} as const

const notificationLogs = {
  read: 'TASKSVC_NOTIFICATION_LOG_READ',
} as const

export const permissions = {
  superuser,
  members,
  tasks,
  taskInstances,
  taskItems,
  taskInstanceItems,
  notificationConfigs,
  notificationLogs,
} as const
