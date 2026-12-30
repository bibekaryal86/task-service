import type { JobRunStatus, JobSpec } from '@/api/jobs/jobs.types'
import { logger } from '@/lib/logger'
import type { EmailMessage, EmailSender } from '@/notifications/emailSender'
import { esc } from '@/notifications/text'
import type { JobRunner } from '@/workers/job.runner'

export const MONITOR_JOB = 'monitor-jobs'
const FAILING_AFTER_RUNS = 3
const REPEAT_ALERT_MS = 24 * 3_600_000

type Problem = { job: JobRunStatus; stuck: boolean; reason: string }

const ms = (value: string | Date) => new Date(value).getTime()
const time = (value: string | Date | null) => (value ? new Date(value).toISOString() : 'never')

function findProblem(job: JobRunStatus, spec: JobSpec, now: number): Problem | null {
  if (!job.lastStartedAt) return null
  const running = job.status === 'running'
  const runningMs = now - ms(job.lastStartedAt)
  if (running && runningMs > spec.maxRuntimeMs) {
    return { job, stuck: true, reason: `stuck: running for ${Math.floor(runningMs / 60_000)} minutes` }
  }

  const runs = FAILING_AFTER_RUNS + (running ? 1 : 0) // the run in progress may still succeed
  // estimated from the time since the last success, because failure_count never resets and misses interrupted runs
  const failing = job.lastSuccessAt
    ? ms(job.lastStartedAt) - ms(job.lastSuccessAt) > (runs - 0.5) * spec.minGapMs
    : job.runCount >= runs
  return failing
    ? { job, stuck: false, reason: `failing: no success in about the last ${FAILING_AFTER_RUNS} runs` }
    : null
}

function buildAlert(problems: Problem[], to: string): EmailMessage {
  const blocks = problems.map(({ job, reason }) => ({
    title: `${job.name} is ${reason}`,
    details: [
      `Last started: ${time(job.lastStartedAt)}`,
      `Last success: ${time(job.lastSuccessAt)}`,
      `Last error: ${job.lastError?.slice(0, 500) ?? 'none recorded'}`,
    ],
  }))

  return {
    subject: `Job alert: ${problems.map(({ job, stuck }) => `${job.name} ${stuck ? 'stuck' : 'failing'}`).join(', ')}`,
    textBody: blocks.map((b) => [b.title, ...b.details].join('\n')).join('\n\n'),
    htmlBody: blocks
      .map((b) => `<p><strong>${esc(b.title)}</strong><br>${b.details.map(esc).join('<br>')}</p>`)
      .join(''),
    to: [to],
  }
}

function readAlerted(jobs: JobRunStatus[]): Record<string, string> {
  const result = jobs.find((j) => j.name === MONITOR_JOB)?.lastResult as { alerted?: Record<string, string> } | null
  return result?.alerted ?? {}
}

export async function monitorJobsJob(runner: JobRunner, sender: EmailSender, to: string, specs: JobSpec[]) {
  const now = Date.now()
  const jobs = await runner.jobRunStatus()
  const problems = jobs.flatMap((job) => {
    const spec = specs.find((s) => s.name === job.name)
    return spec ? (findProblem(job, spec, now) ?? []) : []
  })

  const previous = readAlerted(jobs)
  const alerted: Record<string, string> = {} // only current problems, so one that comes back is reported again
  const unreported = problems.filter(({ job }) => {
    const last = previous[job.name]
    const recent = last !== undefined && now - ms(last) < REPEAT_ALERT_MS
    alerted[job.name] = recent ? last : new Date(now).toISOString()
    return !recent
  })
  if (unreported.length > 0) {
    logger.error({ jobs: unreported.map(({ job, reason }) => ({ job: job.name, reason })) }, 'Jobs need attention')
    await sender.send(buildAlert(unreported, to))
  }

  return {
    stuck: problems.filter((p) => p.stuck).map((p) => p.job.name),
    failing: problems.filter((p) => !p.stuck).map((p) => p.job.name),
    alerted,
  }
}
