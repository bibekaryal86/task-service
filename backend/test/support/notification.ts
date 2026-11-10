import nock from 'nock'

import { env } from '@/config/env'

export type EmailRequest = {
  subject: string
  htmlBody: string
  textBody: string
  recipients: { to: string[] }
}

/** What the stubbed notification service received (accepted requests only) and how it answers. */
export const outbox = { sent: [] as EmailRequest[], status: 200, body: 'accepted' }

export function resetOutbox() {
  outbox.sent.length = 0
  outbox.status = 200
  outbox.body = 'accepted'
}

/**
 * Stubs the email provider at the HTTP layer, so the real sender runs.
 * Call it after stubAuthService(), because that one clears every nock rule first.
 * Needs NOTIFICATION_API_URL in the test environment, and notifications enabled, or the real sender never calls out.
 */
export function stubNotificationService() {
  const url = env.notification.apiUrl
  if (!url) throw new Error('NOTIFICATION_API_URL must be set in the test environment')
  const endpoint = new URL(url)

  const scope = nock(endpoint.origin).persist()
  scope.on('request', (_req: unknown, _interceptor: unknown, body: string) => {
    if (outbox.status < 400) outbox.sent.push(JSON.parse(body) as EmailRequest)
  })
  scope.post(endpoint.pathname).reply(() => [outbox.status, outbox.body] as [number, string])
}
