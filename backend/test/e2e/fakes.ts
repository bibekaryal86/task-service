import express, { type Express } from 'express'
import type { AuthToken } from 'task-service-common'

import { PASSWORD, type User, users } from './config'

const tokenOf = (user: User) => `eyJhbGciOiJub25lIn0.eyJleHAiOjQxMDAwMDAwMDB9.user-${user.id}` // expires in 2099
const everyone: User[] = Object.values(users)

const authToken = (user: User): AuthToken => ({
  platform: { id: 1, platformName: 'e2e' },
  profile: { id: user.id, email: user.email },
  roles: [{ id: 1, roleName: 'e2e' }],
  permissions: user.permissions.map((permissionName, i) => ({ id: i + 1, permissionName })),
  isSuperUser: false,
})

const status = (errMsg = '') => ({ responseMetadata: { responseStatusInfo: { errMsg } } })

/**
 * The two services the app depends on: the auth service, which the backend both proxies to (middleware/proxy.ts) and
 * asks to validate tokens (lib/authsvc.ts), and the email service, which accepts everything and sends nothing.
 */
export const createFakes = (reset: () => Promise<void>): Express => {
  const app = express()
  app.use(express.json())

  app.post('/reset', async (_req, res) => {
    await reset()
    res.sendStatus(204)
  })

  app.post('/v1/cors/platform/:platformId/login', (req, res) => {
    const user = everyone.find((u) => u.email === req.body.email)
    if (!user || req.body.password !== PASSWORD) {
      res.status(401).json(status('Invalid email or password'))
      return
    }
    res.cookie('refresh_token', `refresh-${user.id}`, { httpOnly: true, path: '/' })
    res.cookie('csrf_token', `csrf-${user.id}`, { path: '/' })
    res.json({ accessToken: tokenOf(user), authToken: authToken(user), ...status() })
  })

  app.get('/v1/cors/platform/:platformId/profile/:profileId/logout', (_req, res) => {
    res.json(status())
  })

  app.get('/v1/sso/:appId/validate/token', (req, res) => {
    const user = everyone.find((u) => req.headers.authorization === `Bearer ${tokenOf(u)}`)
    if (user) res.json(authToken(user))
    else res.sendStatus(401)
  })

  app.get('/v1/sso/:appId/ba_profiles/list', (_req, res) => {
    const profiles = everyone.map(({ id, name, email }) => {
      const [firstName, lastName] = name.split(' ')
      return { id, firstName, lastName, email }
    })
    res.json({ profiles })
  })

  app.post('/email', (_req, res) => {
    res.send('accepted')
  })

  return app
}
