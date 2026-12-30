import { env } from '@/config/env'
import { logger } from '@/lib/logger'
import { createAxiosClient, ExternalApiError } from '@/utils/axios'

export interface EmailMessage {
  subject: string
  htmlBody: string
  textBody: string
  to: string[]
}

export class EmailSendError extends Error {
  constructor(
    message: string,
    readonly providerResponse?: string, // kept in the DB, never sent to clients
  ) {
    super(message)
  }
}

export interface EmailSender {
  send(message: EmailMessage): Promise<{ providerResponse: string }>
}

export class HttpEmailSender implements EmailSender {
  private readonly api: ReturnType<typeof createAxiosClient>

  constructor(
    url: string,
    private readonly fromName: string,
  ) {
    this.api = createAxiosClient({
      baseURL: url,
      serviceName: 'notificationsvc',
      headers: {
        Authorization: `Basic ${Buffer.from(`${env.notification.basicUser}:${env.notification.basicPassword}`).toString('base64')}`,
      },
    })
  }

  async send(m: EmailMessage): Promise<{ providerResponse: string }> {
    try {
      const response = await this.api.post<unknown>('', {
        subject: m.subject,
        htmlBody: m.htmlBody,
        textBody: m.textBody,
        emailFromName: this.fromName,
        recipients: { to: m.to },
      })
      return { providerResponse: formatProviderResponse(response).slice(0, 2000) }
    } catch (err) {
      if (!(err instanceof ExternalApiError)) throw err

      if (err.status !== undefined) {
        throw new EmailSendError(
          `Email API returned HTTP ${err.status}`,
          formatProviderResponse(err.details).slice(0, 2000),
        )
      }

      throw new EmailSendError(`Email API unreachable: ${err.code ?? 'unknown error'}`)
    }
  }
}

function formatProviderResponse(body: unknown): string {
  if (typeof body === 'string') return body
  return JSON.stringify(body) ?? ''
}

/** For development: nothing leaves the machine. Logs counts only, never addresses. */
export class LogEmailSender implements EmailSender {
  async send(m: EmailMessage) {
    logger.info(
      { subject: m.subject, recipients: m.to.length },
      'Email (not sent: development, or notifications disabled)',
    )
    return { providerResponse: 'logged only' }
  }
}

const createSender = (enabled: boolean): EmailSender =>
  env.isProd && enabled
    ? new HttpEmailSender(env.notification.apiUrl, env.notification.emailFromName)
    : new LogEmailSender()

export const createEmailSender = () => createSender(env.notification.enabled)

/** For job alerts, which do not depend on NOTIFICATIONS_ENABLED. */
export const createAlertSender = () => createSender(true)
