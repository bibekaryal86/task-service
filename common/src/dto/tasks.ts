import { z } from 'zod'

import { AuditLogDtoSchema } from './audit'
import { RecurrenceFrequencySchema, TaskEffortSchema, TaskInstanceStatusSchema, TaskPrioritySchema } from './enums'
import { IdStringSchema } from './request'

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
  endDate: z.iso.datetime().optional(),
  isActive: z.boolean().default(true),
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
  endDate: z.iso.datetime().optional(),
}

export const TaskInstanceDtoSchema = z.object({
  id: IdStringSchema,
  taskId: IdStringSchema,
  task: TaskDtoSchema.nullable().optional(),
  dueDate: z.iso.datetime(),
  assignedTo: IdStringSchema,
  status: TaskInstanceStatusSchema,
  notes: z.string().optional().default(''),
  originalDueDate: z.iso.datetime(),
  originalAssignedTo: IdStringSchema,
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
  assignedTo: IdStringSchema,
  status: TaskInstanceStatusSchema,
  notes: z.string().optional().default(''),
  completedBy: IdStringSchema.nullable().optional(),
  completedAt: z.iso.datetime().nullable().optional(),
}

export const TaskItemDtoSchema = z.object({
  id: IdStringSchema,
  taskId: IdStringSchema,
  task: TaskDtoSchema.nullable().optional(),
  title: z.string().min(1),
  description: z.string().optional().default(''),
  position: z.number().min(1),
  isActive: z.boolean().default(true),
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
  isActive: z.boolean().default(true),
}

export const TaskInstanceItemDtoSchema = z.object({
  id: IdStringSchema,
  taskId: IdStringSchema,
  task: TaskDtoSchema.nullable().optional(),
  taskInstanceId: IdStringSchema,
  taskInstance: TaskInstanceDtoSchema.nullable().optional(),
  taskItemId: IdStringSchema,
  taskItem: TaskItemDtoSchema.nullable().optional(),
  title: z.string().min(1),
  position: z.number().min(1),
  isCompleted: z.boolean().default(false),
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
  isCompleted: z.boolean().default(false),
  notes: z.string().optional().default(''),
}

export const TaskCreateSchema = z.object({
  ...taskRequestFields,
})

export const TaskUpdateSchema = z
  .object(taskRequestFields)
  .partial()
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'At least one field is required')

export const TaskInstanceCreateSchema = z.object({
  ...taskInstanceRequestFields,
})

export const TaskInstanceUpdateSchema = z
  .object(taskInstanceRequestFields)
  .partial()
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'At least one field is required')

export const TaskItemCreateSchema = z.object({
  ...taskItemRequestFields,
})

export const TaskItemUpdateSchema = z
  .object(taskItemRequestFields)
  .partial()
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'At least one field is required')

export const TaskInstanceItemCreateSchema = z.object({
  ...taskInstanceItemRequestFields,
})

export const TaskInstanceItemUpdateSchema = z
  .object(taskInstanceItemRequestFields)
  .partial()
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'At least one field is required')

export type TaskDto = z.infer<typeof TaskDtoSchema>
export type TaskCreateRequest = z.infer<typeof TaskCreateSchema>
export type TaskUpdateRequest = z.infer<typeof TaskUpdateSchema>

export type TaskInstanceDto = z.infer<typeof TaskInstanceDtoSchema>
export type TaskInstanceCreateRequest = z.infer<typeof TaskInstanceCreateSchema>
export type TaskInstanceUpdateRequest = z.infer<typeof TaskInstanceUpdateSchema>

export type TaskItemDto = z.infer<typeof TaskItemDtoSchema>
export type TaskItemCreateRequest = z.infer<typeof TaskItemCreateSchema>
export type TaskItemUpdateRequest = z.infer<typeof TaskItemUpdateSchema>

export type TaskInstanceItemDto = z.infer<typeof TaskInstanceItemDtoSchema>
export type TaskInstanceItemCreateRequest = z.infer<typeof TaskInstanceItemCreateSchema>
export type TaskInstanceItemUpdateRequest = z.infer<typeof TaskInstanceItemUpdateSchema>
