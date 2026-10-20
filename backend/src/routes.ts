import { Router } from 'express'

import { membersRouterV1 } from '@/api/members/members.router'

/** Everything mounted here is served under /api/v1 */
export const v1Router = Router()
v1Router.use('/members', membersRouterV1)
