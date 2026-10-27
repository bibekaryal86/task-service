import { z } from 'zod'

import { AuditLogDtoSchema } from './audit'
import { NotificationStatusSchema, NotificationTypeSchema } from './enums'
import { IdStringSchema } from './request'

export const NotificationConfigDtoSchema = z.object({
  id: IdStringSchema,
  taskId: IdStringSchema,
  leadTime: z.string().min(1),
  sendTime: z.iso.time(),
  isActive: z.boolean().default(true),
  createdAt: z.iso.datetime().optional(),
  createdBy: IdStringSchema.nullable().optional(),
  createdByUser: z.string().nullable().default(''),
  updatedAt: z.iso.datetime().optional(),
  updatedBy: IdStringSchema.nullable().optional(),
  updatedByUser: z.string().nullable().default(''),
  history: AuditLogDtoSchema.array().optional().default([]),
})

const notificationConfigRequestFields = {
  taskId: IdStringSchema,
  leadTime: z.string().min(1),
  sendTime: z.string().min(1),
  isActive: z.boolean().default(true),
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

export type NotificationConfigDto = z.infer<typeof NotificationConfigDtoSchema>
export type NotificationConfigCreateRequest = z.infer<typeof NotificationConfigCreateSchema>
export type NotificationConfigUpdateRequest = z.infer<typeof NotificationConfigUpdateSchema>

export type NotificationLogDto = z.infer<typeof NotificationLogDtoSchema>
