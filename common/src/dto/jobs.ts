import { z } from 'zod'

import { JobStatusSchema } from './enums.ts'

export const JobRunStatusDtoSchema = z.object({
  name: z.string(),
  status: JobStatusSchema,
  nextRunAt: z.iso.datetime(),
  lastStartedAt: z.iso.datetime().nullable().optional(),
  lastFinishedAt: z.iso.datetime().nullable().optional(),
  lastSuccessAt: z.iso.datetime().nullable().optional(),
  lastDurationMs: z.number().nullable().optional(),
  lastResult: z.record(z.string(), z.unknown()).nullable(),
  lastError: z.string().nullable().optional(),
  runCount: z.number().int().nonnegative().default(0),
  failureCount: z.number().int().nonnegative().default(0),
})

export const JobRunOutcomeDtoSchema = z.object({
  job: z.string(),
  ran: z.boolean(),
  result: z.record(z.string(), z.unknown()).nullable(),
  nextRunAt: z.iso.datetime().nullable(),
})

export type JobRunStatusDto = z.infer<typeof JobRunStatusDtoSchema>
export type JobRunOutcomeDto = z.infer<typeof JobRunOutcomeDtoSchema>
