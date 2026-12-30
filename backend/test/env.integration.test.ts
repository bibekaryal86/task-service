import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

beforeEach(() => {
  vi.resetModules() // env is read once, when the module loads
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('NOTIFICATIONS_ENABLED', () => {
  it.each([
    ['true', true, 'HttpEmailSender'],
    ['false', false, 'LogEmailSender'],
    ['0', false, 'LogEmailSender'],
  ])('%s: enabled is %s and emails go through %s', async (value, enabled, sender) => {
    vi.stubEnv('NOTIFICATIONS_ENABLED', value)

    const { env } = await import('@/config/env')
    const { createEmailSender } = await import('@/notifications/emailSender')

    expect(env.isProd).toBe(true) // real emails are only possible in production
    expect(env.notification.enabled).toBe(enabled)
    expect(createEmailSender().constructor.name).toBe(sender)
  })
})

describe('job alerts', () => {
  it.each([
    ['production', 'true'],
    ['production', 'false'],
    ['sandbox', 'true'],
    ['sandbox', 'false'],
  ])('in %s with NOTIFICATIONS_ENABLED=%s: are really sent by the monitor', async (nodeEnv, enabled) => {
    vi.stubEnv('NODE_ENV', nodeEnv)
    vi.stubEnv('NOTIFICATIONS_ENABLED', enabled)
    for (const name of ['PGHOST', 'PGDATABASE', 'PGSCHEMA', 'PGUSER', 'PGPASSWORD'])
      vi.stubEnv(`${name}_SANDBOX`, 'test')
    vi.doMock('@/database/drizzle', () => ({
      db: {
        execute: async () => ({
          rows: [
            { name: 'cleanup', status: 'running', lastStartedAt: new Date(0), lastSuccessAt: null, lastError: null },
          ],
        }),
      },
    }))
    const { env } = await import('@/config/env')
    const { HttpEmailSender } = await import('@/notifications/emailSender')
    const send = vi.spyOn(HttpEmailSender.prototype, 'send').mockResolvedValue({ providerResponse: 'accepted' })
    const { createJobs } = await import('@/workers/job.definitions')

    await createJobs()
      .find((j) => j.name === 'monitor-jobs')
      ?.execute()

    expect(env.isProd).toBe(nodeEnv === 'production')
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0]?.[0]).toMatchObject({ subject: 'Job alert: cleanup stuck', to: [env.jobs.alertEmail] })
    vi.doUnmock('@/database/drizzle')
  })
})

describe('LOG_BODY', () => {
  it.each([
    ['true', true],
    ['false', false],
  ])('%s: log.body is %s', async (value, expected) => {
    vi.stubEnv('LOG_BODY', value)

    const { env } = await import('@/config/env')

    expect(env.log.body).toBe(expected)
  })
})

describe('USE_DIGEST_NOTIFICATION', () => {
  it.each([
    [undefined, false],
    ['false', false],
    ['true', true],
  ])('%s: notification.useDigest is %s', async (value, expected) => {
    vi.stubEnv('USE_DIGEST_NOTIFICATION', value)

    const { env } = await import('@/config/env')

    expect(env.notification.useDigest).toBe(expected)
  })
})

describe('boolean settings', () => {
  it.each(['NOTIFICATIONS_ENABLED', 'USE_DIGEST_NOTIFICATION', 'LOG_BODY'])(
    '%s: refuses to start with a non-boolean value',
    async (name) => {
      vi.stubEnv(name, 'maybe')
      vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.spyOn(process, 'exit').mockImplementation(() => {
        throw new Error('exit')
      })

      await expect(import('@/config/env')).rejects.toThrow('exit')
    },
  )
})

describe('JOB_ALERT_EMAIL', () => {
  it.each([
    [undefined, 'job-alerts@example.com'],
    ['ops@example.test', 'ops@example.test'],
  ])('%s: alerts go to %s', async (value, expected) => {
    vi.stubEnv('JOB_ALERT_EMAIL', value)

    const { env } = await import('@/config/env')

    expect(env.jobs.alertEmail).toBe(expected)
  })
})
