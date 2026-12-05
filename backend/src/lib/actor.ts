import { sql } from 'drizzle-orm'
import type { Request } from 'express'
import type { AuthToken } from 'task-service-common'

import type { Member } from '@/api/members/members.types'
import { db } from '@/database/drizzle'
import { BadRequestError, UnauthorizedError } from '@/errors'

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]
export type Executor = typeof db | Tx
export type AuthedRequest = Request & { auth?: AuthToken }

export function getActorId(req: AuthedRequest): number {
  const id = req.auth?.profile.id
  if (!id) throw new UnauthorizedError('Token has no user profile...')
  return id
}

export function getMember(req: AuthedRequest, members: readonly Member[]): Member {
  const email = req.auth?.profile.email
  const member = email ? members.find((m) => m.email === email) : null
  if (!member) throw new BadRequestError('No member record matches your account...')
  return member
}

export function runAsActor<T>(actorId: number, tx: Tx | undefined, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return tx ? fn(tx) : withActor(actorId, fn)
}

export function withActor<T>(actorId: number, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    // is_local = true: scoped to this transaction, so it can't leak across pooled connections
    await tx.execute(sql`SELECT set_config('app.user_id', ${String(actorId)}, true)`)
    return fn(tx)
  })
}
