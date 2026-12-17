import { z } from 'zod'

import { AuditLogDtoSchema } from './audit.ts'
import { LeadTimeSchema, NotificationStatusSchema, NotificationTypeSchema } from './enums.ts'
import type { MemberDtoClean } from './members.ts'
import { IdStringSchema, SendTimeSchema } from './request.ts'
import type { TaskDtoClean, TaskInstanceDtoClean } from './tasks.ts'

export const NotificationConfigDtoSchema = z.object({
  id: IdStringSchema,
  taskId: IdStringSchema,
  leadTime: LeadTimeSchema,
  sendTime: SendTimeSchema,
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
  leadTime: LeadTimeSchema,
  sendTime: SendTimeSchema,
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

export const NotificationConfigCreateSchema = z
  .object({
    ...notificationConfigRequestFields,
  })
  .strict()

export const NotificationConfigUpdateSchema = z
  .object(notificationConfigRequestFields)
  .partial()
  .strict()
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'At least one field is required')

export type NotificationConfigDto = z.infer<typeof NotificationConfigDtoSchema> & { task: TaskDtoClean | null }
export type NotificationConfigDtoClean = Omit<z.infer<typeof NotificationConfigDtoSchema>, 'history'>
export type NotificationConfigCreateRequest = z.infer<typeof NotificationConfigCreateSchema>
export type NotificationConfigUpdateRequest = z.infer<typeof NotificationConfigUpdateSchema>

export type NotificationLogDto = z.infer<typeof NotificationLogDtoSchema> & {
  notificationConfig: NotificationConfigDtoClean | null
  task: TaskDtoClean | null
  taskInstance: TaskInstanceDtoClean | null
  recipientMember: MemberDtoClean | null
}
