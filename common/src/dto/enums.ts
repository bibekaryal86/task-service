import { z } from 'zod'

const keysOf = <T extends Record<string, string>>(obj: T) =>
  Object.keys(obj) as [keyof T & string, ...(keyof T & string)[]]

export const recurrenceFrequencies = {
  once: 'Occurs once',
  daily: 'Repeats every day',
  weekly: 'Repeats every week',
  biweekly: 'Repeats every two weeks',
  monthly: 'Repeats every month',
  quarterly: 'Repeats every three months',
  semiannually: 'Repeats every six months',
  annually: 'Repeats every year',
} as const
export type RecurrenceFrequency = keyof typeof recurrenceFrequencies
export const RecurrenceFrequencySchema = z.enum(keysOf(recurrenceFrequencies))

export const taskInstanceStatuses = {
  pending: 'Not yet completed',
  completed: 'Completed',
  skipped: 'Skipped',
} as const
export type TaskInstanceStatus = keyof typeof taskInstanceStatuses
export const TaskInstanceStatusSchema = z.enum(keysOf(taskInstanceStatuses))

export const notificationTypes = {
  manual: 'Manually sent notification',
  automatic: 'Automatically sent notification',
} as const
export type NotificationType = keyof typeof notificationTypes
export const NotificationTypeSchema = z.enum(keysOf(notificationTypes))

export const notificationStatuses = {
  pending: 'Not yet sent',
  sent: 'Sent successfully',
  failed: 'Failed to send',
  cancelled: 'Cancelled before sending',
} as const
export type NotificationStatus = keyof typeof notificationStatuses
export const NotificationStatusSchema = z.enum(keysOf(notificationStatuses))

export const taskPriorities = {
  low: 'Low priority',
  medium: 'Medium priority',
  high: 'High priority',
  urgent: 'Urgent priority',
} as const
export type TaskPriority = keyof typeof taskPriorities
export const TaskPrioritySchema = z.enum(keysOf(taskPriorities))

export const taskEfforts = {
  small: 'Small effort',
  medium: 'Medium effort',
  large: 'Large effort',
  extra_large: 'Extra-large effort',
} as const
export type TaskEffort = keyof typeof taskEfforts
export const TaskEffortSchema = z.enum(keysOf(taskEfforts))

export const auditActions = {
  created: 'Record created',
  updated: 'Record updated',
  deleted: 'Record deleted',
} as const
export type AuditAction = keyof typeof auditActions
export const AuditActionSchema = z.enum(keysOf(auditActions))
