import { jobRun } from '@/database/schema'

export type JobRunStatus = typeof jobRun.$inferSelect

export type JobRunOutcome = {
  job: string
  ran: boolean
  result: Record<string, unknown>
  nextRunAt: Date | null
}

export type JobSpec = {
  name: string
  minGapMs: number
  maxRuntimeMs: number
}

export type ScheduledJob = JobSpec & {
  cron: string
  execute: () => Promise<Record<string, unknown>>
}
