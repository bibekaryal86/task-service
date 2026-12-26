import { permissions } from 'task-service-common'

// Shared by the server for the browser tests (this folder) and the tests themselves (frontend/tests/e2e).

export const HOST = '127.0.0.1'
export const APP_PORT = 7411 // not the ports of `npm run dev`, so both can run at the same time
export const FAKES_PORT = 7412
export const APP_URL = `http://${HOST}:${APP_PORT}`
export const FAKES_URL = `http://${HOST}:${FAKES_PORT}`

export const PASSWORD = 'correct-password'

const every = Object.values(permissions).flatMap((group) => Object.values(group))

/** The people who can sign in. The ids are also those of the members that `reset` creates. */
export const users = {
  ada: { id: 1, name: 'ADA LOVELACE', email: 'ada@example.com', permissions: every },
  bob: {
    id: 2,
    name: 'BOB BUILDER',
    email: 'bob@example.com',
    permissions: [permissions.tasks.read, permissions.taskInstances.read] as string[],
  },
}
export type User = (typeof users)[keyof typeof users]
