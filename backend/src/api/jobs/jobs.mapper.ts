import { type JobRunStatusDto, type JobStatus } from 'task-service-common'

import type { JobRunStatus } from '@/api/jobs/jobs.types'
import { toIsoString, toNumber, toObject } from '@/utils/common'

export const toJobRunStatusDTOs = (entities: JobRunStatus[]) => entities.map(toJobRunStatusDTO)

export const toJobRunStatusDTO = (entity: JobRunStatus): JobRunStatusDto => ({
  name: entity.name,
  status: entity.status as JobStatus,
  nextRunAt: toIsoString(entity.nextRunAt),
  lastStartedAt: toIsoString(entity.lastStartedAt),
  lastFinishedAt: toIsoString(entity.lastFinishedAt),
  lastSuccessAt: toIsoString(entity.lastSuccessAt),
  lastDurationMs: toNumber(entity.lastDurationMs),
  lastResult: toObject(entity.lastResult),
  lastError: entity.lastError ?? '',
  runCount: toNumber(entity.runCount),
  failureCount: toNumber(entity.failureCount),
})
