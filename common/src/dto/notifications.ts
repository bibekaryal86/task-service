import { z } from 'zod'

import { AuditLogDtoSchema } from './audit'
import { NotificationStatusSchema, NotificationTypeSchema } from './enums'
import type { MemberDto } from './members'
import { IdStringSchema } from './request'
import type { TaskDto, TaskInstanceDto } from './tasks'

export const NotificationConfigDtoSchema = z.object({
  id: IdStringSchema,
  taskId: IdStringSchema,
  leadTime: z.string().min(1),
  sendTime: z.iso.time(),
  isActive: z.boolean(),
  createdAt: z.iso.datetime(),
  createdBy: IdStringSchema.nullable().optional(),
  createdByUser: z.string().nullable().default(''),
  updatedAt: z.iso.datetime(),
  updatedBy: IdStringSchema.nullable().optional(),
  updatedByUser: z.string().nullable().default(''),
  history: AuditLogDtoSchema.array().optional().default([]),
})

const notificationConfigRequestFields = {
  taskId: IdStringSchema,
  leadTime: z.string().min(1),
  sendTime: z.string().min(1),
  isActive: z.boolean(),
}

export const NotificationLogDtoSchema = z.object({
  id: IdStringSchema,
  notificationConfigId: IdStringSchema,
  taskId: IdStringSchema,
  taskInstanceId: IdStringSchema,
  notificationType: NotificationTypeSchema,
  recipientMemberId: IdStringSchema,
  sentAt: z.iso.datetime(),
  status: NotificationStatusSchema,
  messageDetails: z.string().nullable().optional(),
  providerResponse: z.string().nullable().optional(),
  errorDetails: z.string().nullable().optional(),
  attemptCount: z.number().default(0),
})

export const NotificationConfigCreateSchema = z.object({
  ...notificationConfigRequestFields,
})

export const NotificationConfigUpdateSchema = z
  .object(notificationConfigRequestFields)
  .partial()
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'At least one field is required')

export type NotificationConfigDto = z.infer<typeof NotificationConfigDtoSchema> & { task: TaskDto | null }
export type NotificationConfigCreateRequest = z.infer<typeof NotificationConfigCreateSchema>
export type NotificationConfigUpdateRequest = z.infer<typeof NotificationConfigUpdateSchema>

export type NotificationLogDto = z.infer<typeof NotificationLogDtoSchema> & {
  notificationConfig: NotificationConfigDto | null
  task: TaskDto | null
  taskInstance: TaskInstanceDto | null
  recipientMember: MemberDto | null
}
