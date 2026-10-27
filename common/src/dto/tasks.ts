import { z } from 'zod'

import { AuditLogDtoSchema } from './audit'
import { RecurrenceFrequencySchema, TaskEffortSchema, TaskInstanceStatusSchema, TaskPrioritySchema } from './enums'
import { IdStringSchema } from './request'

export const TaskDtoSchema = z.object({
  id: IdStringSchema,
  title: z.string().min(1),
  description: z.string().optional().default(''),
  recurrence: RecurrenceFrequencySchema.optional(),
  priority: TaskPrioritySchema.optional(),
  effort: TaskEffortSchema.optional(),
  taskArea: z.array(z.string()).optional().default([]),
  assignedTo: IdStringSchema,
  startDate: z.iso.datetime(),
  endDate: z.iso.datetime().optional(),
  isActive: z.boolean().default(true),
  createdAt: z.iso.datetime().optional(),
  createdBy: IdStringSchema.nullable().optional(),
  createdByUser: z.string().nullable().default(''),
  updatedAt: z.iso.datetime().optional(),
  updatedBy: IdStringSchema.nullable().optional(),
  updatedByUser: z.string().nullable().default(''),
  history: AuditLogDtoSchema.array().optional().default([]),
})

export const TaskInstanceDtoSchema = z.object({
  id: IdStringSchema,
  taskId: IdStringSchema,
  dueDate: z.iso.datetime(),
  assignedTo: IdStringSchema,
  status: TaskInstanceStatusSchema,
  notes: z.string().optional().default(''),
  originalDueDate: z.iso.datetime(),
  originalAssignedTo: IdStringSchema,
  completedBy: IdStringSchema.nullable().optional(),
  completedAt: z.iso.datetime().optional(),
  createdAt: z.iso.datetime().optional(),
  createdBy: IdStringSchema.nullable().optional(),
  createdByUser: z.string().nullable().default(''),
  updatedAt: z.iso.datetime().optional(),
  updatedBy: IdStringSchema.nullable().optional(),
  updatedByUser: z.string().nullable().default(''),
  history: AuditLogDtoSchema.array().optional().default([]),
})

export const TaskItemDtoSchema = z.object({
  id: IdStringSchema,
  taskId: IdStringSchema,
  title: z.string().min(1),
  description: z.string().optional().default(''),
  position: z.number().min(1),
  isActive: z.boolean().default(true),
  createdAt: z.iso.datetime().optional(),
  createdBy: IdStringSchema.nullable().optional(),
  createdByUser: z.string().nullable().default(''),
  updatedAt: z.iso.datetime().optional(),
  updatedBy: IdStringSchema.nullable().optional(),
  updatedByUser: z.string().nullable().default(''),
  history: AuditLogDtoSchema.array().optional().default([]),
})

export const TaskInstanceItemDtoSchema = z.object({
  id: IdStringSchema,
  taskId: IdStringSchema,
  taskInstanceId: IdStringSchema,
  taskItemId: IdStringSchema,
  title: z.string().min(1),
  position: z.number().min(1),
  isCompleted: z.boolean().default(false),
  notes: z.string().optional().default(''),
  completedBy: IdStringSchema.nullable().optional(),
  completedAt: z.iso.datetime().optional(),
  createdAt: z.iso.datetime().optional(),
  createdBy: IdStringSchema.nullable().optional(),
  createdByUser: z.string().nullable().default(''),
  updatedAt: z.iso.datetime().optional(),
  updatedBy: IdStringSchema.nullable().optional(),
  updatedByUser: z.string().nullable().default(''),
  history: AuditLogDtoSchema.array().optional().default([]),
})
