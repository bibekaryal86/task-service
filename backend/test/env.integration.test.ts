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
