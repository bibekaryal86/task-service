import { type JobRunOutcomeDto, type JobRunStatusDto } from 'task-service-common'

import type { JobRunOutcome, JobRunStatus } from '@/api/jobs/jobs.types'

export const toJobRunStatusDTOs = (entities: JobRunStatus[]) => entities.map(toJobRunStatusDTO)

export const toJobRunStatusDTO = (entity: JobRunStatus): JobRunStatusDto => ({
  name: entity.name,
  status: entity.status,
  nextRunAt: entity.nextRunAt.toISOString(),
  lastStartedAt: entity.lastStartedAt?.toISOString(),
  lastFinishedAt: entity.lastFinishedAt?.toISOString(),
  lastSuccessAt: entity.lastSuccessAt?.toISOString(),
  lastDurationMs: entity.lastDurationMs,
  lastResult: entity.lastResult as Record<string, unknown> | null,
  lastError: entity.lastError,
  runCount: BigInt(entity.runCount),
  failureCount: BigInt(entity.runCount),
})

export const toJobRunOutcomeDTO = (entity: JobRunOutcome): JobRunOutcomeDto => ({
  job: entity.job,
  ran: entity.ran,
  result: entity.result,
  nextRunAt: entity.nextRunAt?.toISOString() || '',
})
