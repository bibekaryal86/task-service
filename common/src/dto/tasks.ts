import { z } from 'zod'

import { AuditLogDtoSchema } from './audit'
import {
  LeadTimeSchema,
  RecurrenceFrequencySchema,
  TaskEffortSchema,
  TaskInstanceStatusSchema,
  TaskPrioritySchema,
} from './enums'
import type { NotificationConfigDtoClean } from './notifications'
import { IdStringSchema, SendTimeSchema } from './request'

export const TaskDtoSchema = z.object({
  id: IdStringSchema,
  title: z.string().min(1),
  description: z.string().optional().default(''),
  recurrence: RecurrenceFrequencySchema,
  priority: TaskPrioritySchema,
  effort: TaskEffortSchema,
  taskArea: z.array(z.string()).optional().default([]),
  assignedTo: IdStringSchema,
  startDate: z.iso.datetime(),
  endDate: z.iso.datetime().nullable().optional(),
  isActive: z.boolean(),
  createdAt: z.iso.datetime(),
  createdBy: IdStringSchema.nullable().optional(),
  createdByUser: z.string().nullable().default(''),
  updatedAt: z.iso.datetime(),
  updatedBy: IdStringSchema.nullable().optional(),
  updatedByUser: z.string().nullable().default(''),
  history: AuditLogDtoSchema.array().optional().default([]),
})

const taskRequestFields = {
  title: z.string().min(1),
  description: z.string().optional().default(''),
  recurrence: RecurrenceFrequencySchema,
  priority: TaskPrioritySchema,
  effort: TaskEffortSchema,
  taskArea: z.array(z.string()).optional().default([]),
  assignedTo: IdStringSchema,
  startDate: z.iso.datetime(),
  endDate: z.iso.datetime().nullable().optional(),
  isActive: z.boolean(),
}

export const TaskInstanceDtoSchema = z.object({
  id: IdStringSchema,
  taskId: IdStringSchema,
  dueDate: z.iso.datetime(),
  assignedTo: IdStringSchema,
  status: TaskInstanceStatusSchema,
  notes: z.string().optional().default(''),
  originalDueDate: z.iso.datetime(),
  originalAssignedTo: IdStringSchema,
  isOverdue: z.boolean().default(false),
  completedBy: IdStringSchema.nullable().optional(),
  completedAt: z.iso.datetime().optional(),
  createdAt: z.iso.datetime(),
  createdBy: IdStringSchema.nullable().optional(),
  createdByUser: z.string().nullable().default(''),
  updatedAt: z.iso.datetime(),
  updatedBy: IdStringSchema.nullable().optional(),
  updatedByUser: z.string().nullable().default(''),
  history: AuditLogDtoSchema.array().optional().default([]),
})

const taskInstanceRequestFields = {
  taskId: IdStringSchema,
  dueDate: z.iso.datetime(),
  assignedTo: IdStringSchema.optional(), // defaults to the task's assignee
  status: TaskInstanceStatusSchema.default('pending'),
  notes: z.string().optional().default(''),
  completedBy: IdStringSchema.nullable().optional(),
  completedAt: z.iso.datetime().nullable().optional(),
}

export const TaskItemDtoSchema = z.object({
  id: IdStringSchema,
  taskId: IdStringSchema,
  title: z.string().min(1),
  description: z.string().optional().default(''),
  position: z.number().min(1),
  isActive: z.boolean(),
  createdAt: z.iso.datetime(),
  createdBy: IdStringSchema.nullable().optional(),
  createdByUser: z.string().nullable().default(''),
  updatedAt: z.iso.datetime(),
  updatedBy: IdStringSchema.nullable().optional(),
  updatedByUser: z.string().nullable().default(''),
  history: AuditLogDtoSchema.array().optional().default([]),
})

const taskItemRequestFields = {
  taskId: IdStringSchema,
  title: z.string().min(1),
  description: z.string().optional().default(''),
  position: z.number().min(1),
  isActive: z.boolean(),
}

export const TaskInstanceItemDtoSchema = z.object({
  id: IdStringSchema,
  taskId: IdStringSchema,
  taskInstanceId: IdStringSchema,
  taskItemId: IdStringSchema,
  title: z.string().min(1),
  position: z.number().min(1),
  isCompleted: z.boolean(),
  notes: z.string().optional().default(''),
  completedBy: IdStringSchema.nullable().optional(),
  completedAt: z.iso.datetime().optional(),
  createdAt: z.iso.datetime(),
  createdBy: IdStringSchema.nullable().optional(),
  createdByUser: z.string().nullable().default(''),
  updatedAt: z.iso.datetime(),
  updatedBy: IdStringSchema.nullable().optional(),
  updatedByUser: z.string().nullable().default(''),
  history: AuditLogDtoSchema.array().optional().default([]),
})

const taskInstanceItemRequestFields = {
  taskId: IdStringSchema,
  taskInstanceId: IdStringSchema,
  taskItemId: IdStringSchema,
  title: z.string().min(1),
  position: z.number().min(1),
  isCompleted: z.boolean(),
  completedBy: IdStringSchema.nullable().optional(),
  completedAt: z.iso.datetime().optional(),
  notes: z.string().optional().default(''),
}

export const TaskCreateSchema = z
  .object({
    ...taskRequestFields,
    items: z
      .array(
        z.object({
          title: z.string().min(1),
          description: z.string().optional().default(''),
        }),
      )
      .max(100)
      .default([]),
    notificationConfigs: z
      .array(z.object({ leadTime: LeadTimeSchema, sendTime: SendTimeSchema }))
      .max(10)
      .default([{ leadTime: '00:00:00', sendTime: '08:00:00' }]),
  })
  .refine((v) => !v.endDate || new Date(v.endDate) > new Date(v.startDate), 'endDate must be after startDate')
  .refine(
    (v) =>
      new Set(v.notificationConfigs.map((c) => `${c.leadTime}|${c.sendTime}`)).size === v.notificationConfigs.length,
    'Duplicate notification config',
  )
  .strict()

export const TaskUpdateSchema = z
  .object(taskRequestFields)
  .partial()
  .strict()
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'At least one field is required')

export const TaskInstanceCreateSchema = z
  .object({
    ...taskInstanceRequestFields,
  })
  .strict()

export const TaskInstanceUpdateSchema = z
  .object({ ...taskInstanceRequestFields, status: TaskInstanceStatusSchema.optional(), notes: z.string().optional() })
  .omit({ taskId: true })
  .partial()
  .strict()
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'At least one field is required')

export const TaskItemCreateSchema = z
  .object({
    ...taskItemRequestFields,
  })
  .strict()

export const TaskItemUpdateSchema = z
  .object(taskItemRequestFields)
  .omit({ taskId: true })
  .partial()
  .strict()
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'At least one field is required')

// no option to create TaskInstanceItems, only update them
// hence no TaskInstanceItemCreateSchema

export const TaskInstanceItemUpdateSchema = z
  .object(taskInstanceItemRequestFields)
  .omit({ taskId: true, taskInstanceId: true, taskItemId: true, title: true, position: true })
  .partial()
  .strict()
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'At least one field is required')

export const TaskInstanceNotesSchema = z.object({ notes: z.string().nullable() }).strict()
export const TaskInstanceCompleteSchema = z
  .object({
    completedBy: IdStringSchema.optional().nullable(), // defaults to the actor if not provided
    completeAllItems: z.boolean().default(false),
  })
  .strict()
export const TaskInstanceNotifySchema = z.object({ recipientMemberId: IdStringSchema.optional() }).strict()

export type TaskDto = z.infer<typeof TaskDtoSchema> & {
  taskInstances: TaskInstanceDtoClean[]
  taskItems: TaskItemDtoClean[]
  notificationConfigs: NotificationConfigDtoClean[]
}
export type TaskDtoClean = Omit<z.infer<typeof TaskDtoSchema>, 'history'>
export type TaskCreateRequest = z.infer<typeof TaskCreateSchema>
export type TaskUpdateRequest = z.infer<typeof TaskUpdateSchema>

export type TaskInstanceDto = z.infer<typeof TaskInstanceDtoSchema> & {
  task: TaskDtoClean | null
  taskInstanceItems: TaskInstanceItemDtoClean[]
}
export type TaskInstanceDtoClean = Omit<z.infer<typeof TaskInstanceDtoSchema>, 'history'>
export type TaskInstanceCreateRequest = z.infer<typeof TaskInstanceCreateSchema>
export type TaskInstanceUpdateRequest = z.infer<typeof TaskInstanceUpdateSchema>

export type TaskInstanceNotesDto = z.infer<typeof TaskInstanceNotesSchema>
export type TaskInstanceCompleteDto = z.infer<typeof TaskInstanceCompleteSchema>
export type TaskInstanceNotifyDto = z.infer<typeof TaskInstanceNotifySchema>

export type TaskItemDto = z.infer<typeof TaskItemDtoSchema> & { task: TaskDtoClean | null }
export type TaskItemDtoClean = Omit<z.infer<typeof TaskItemDtoSchema>, 'history'>
export type TaskItemCreateRequest = z.infer<typeof TaskItemCreateSchema>
export type TaskItemUpdateRequest = z.infer<typeof TaskItemUpdateSchema>

export type TaskInstanceItemDto = z.infer<typeof TaskInstanceItemDtoSchema> & { taskItem: TaskItemDtoClean | null }
export type TaskInstanceItemDtoClean = Omit<z.infer<typeof TaskInstanceItemDtoSchema>, 'history'>
export type TaskInstanceItemUpdateRequest = z.infer<typeof TaskInstanceItemUpdateSchema>
