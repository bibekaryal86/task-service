import type { Request, Response } from 'express'

import { toJobRunStatusDTOs } from '@/api/jobs/jobs.mapper'
import { okResponse } from '@/lib/requestResponse'
import type { JobRunner } from '@/workers/job.runner'

/** Read-only view of the worker jobs. The jobs themselves run on a schedule, see workers/job.definitions.ts */
export class JobsController {
  constructor(private readonly runner: JobRunner) {}

  status = async (_req: Request, _res: Response) => {
    const jobRuns = await this.runner.jobRunStatus()
    return okResponse(toJobRunStatusDTOs(jobRuns))
  }
}
