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
export const recurrenceFrequencyValues = Object.fromEntries(
  Object.keys(recurrenceFrequencies).map((key) => [key, key]),
) as { [K in RecurrenceFrequency]: K }

export const taskInstanceStatuses = {
  pending: 'Not yet completed',
  completed: 'Completed',
  skipped: 'Skipped',
} as const
export type TaskInstanceStatus = keyof typeof taskInstanceStatuses
export const TaskInstanceStatusSchema = z.enum(keysOf(taskInstanceStatuses))
export const taskInstanceStatusValues = Object.fromEntries(
  Object.keys(taskInstanceStatuses).map((key) => [key, key]),
) as { [K in TaskInstanceStatus]: K }

export const notificationTypes = {
  manual: 'Manually sent notification',
  automatic: 'Automatically sent notification',
} as const
export type NotificationType = keyof typeof notificationTypes
export const NotificationTypeSchema = z.enum(keysOf(notificationTypes))
export const notificationTypeValues = Object.fromEntries(Object.keys(notificationTypes).map((key) => [key, key])) as {
  [K in NotificationType]: K
}

export const notificationStatuses = {
  pending: 'Not yet sent',
  sent: 'Sent successfully',
  failed: 'Failed to send',
  cancelled: 'Cancelled before sending',
} as const
export type NotificationStatus = keyof typeof notificationStatuses
export const NotificationStatusSchema = z.enum(keysOf(notificationStatuses))
export const notificationStatusValues = Object.fromEntries(
  Object.keys(notificationStatuses).map((key) => [key, key]),
) as { [K in NotificationStatus]: K }

export const taskPriorities = {
  low: 'Low priority',
  medium: 'Medium priority',
  high: 'High priority',
  urgent: 'Urgent priority',
} as const
export type TaskPriority = keyof typeof taskPriorities
export const TaskPrioritySchema = z.enum(keysOf(taskPriorities))
export const taskPriorityValues = Object.fromEntries(Object.keys(taskPriorities).map((key) => [key, key])) as {
  [K in TaskPriority]: K
}

export const taskEfforts = {
  small: 'Small effort',
  medium: 'Medium effort',
  large: 'Large effort',
  extra_large: 'Extra-large effort',
} as const
export type TaskEffort = keyof typeof taskEfforts
export const TaskEffortSchema = z.enum(keysOf(taskEfforts))
export const taskEffortValues = Object.fromEntries(Object.keys(taskEfforts).map((key) => [key, key])) as {
  [K in TaskEffort]: K
}

export const auditActions = {
  INSERT: 'Record created',
  UPDATE: 'Record updated',
  DELETE: 'Record deleted',
} as const
export type AuditAction = keyof typeof auditActions
export const AuditActionSchema = z.enum(keysOf(auditActions))
export const auditActionValues = Object.fromEntries(Object.keys(auditActions).map((key) => [key, key])) as {
  [K in AuditAction]: K
}

export const jobStatus = {
  running: 'Running',
  successful: 'Successful',
  failed: 'Failed',
} as const
export type JobStatus = keyof typeof jobStatus
export const JobStatusSchema = z.enum(keysOf(jobStatus))
export const jobStatusValues = Object.fromEntries(Object.keys(jobStatus).map((key) => [key, key])) as {
  [K in JobStatus]: K
}

// The following are not in Database
export const leadTimes = {
  '00:00:00': 'At due time',
  // Minutes
  '00:01:00': '1 minute before',
  '00:05:00': '5 minutes before',
  '00:10:00': '10 minutes before',
  '00:15:00': '15 minutes before',
  '00:30:00': '30 minutes before',
  '00:45:00': '45 minutes before',
  // Hours
  '01:00:00': '1 hour before',
  '02:00:00': '2 hours before',
  '03:00:00': '3 hours before',
  '06:00:00': '6 hours before',
  '12:00:00': '12 hours before',
  // Days
  '1 day': '1 day before',
  '2 days': '2 days before',
  '3 days': '3 days before',
  '5 days': '5 days before',
  '7 days': '1 week before',
  '14 days': '2 weeks before',
  '30 days': '30 days before',
} as const
export type LeadTime = keyof typeof leadTimes
export const LeadTimeSchema = z.enum(keysOf(leadTimes))
export const leadTimeValues = Object.fromEntries(Object.keys(leadTimes).map((key) => [key, key])) as {
  [K in LeadTime]: K
}
