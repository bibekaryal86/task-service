import { Router } from 'express'

import { JobsController } from '@/api/jobs/jobs.controller'
import { handleRoute } from '@/lib/requestResponse'
import { JobRunner } from '@/workers/job.runner'

const jobsController = new JobsController(new JobRunner())

export const jobsRouter = Router()

jobsRouter.get('/status', handleRoute(jobsController.status))
