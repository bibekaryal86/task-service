import { sql } from 'drizzle-orm'
import type { Request } from 'express'

import { db } from '@/database/drizzle'
import { UnauthorizedError } from '@/errors'
import type { AuthToken } from '@/lib/auth'

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]
export type Executor = typeof db | Tx
export type AuthedRequest = Request & { auth?: AuthToken }

export function getActorId(req: AuthedRequest): number {
  const id = req.auth?.profile.id
  if (!id) throw new UnauthorizedError('Token has no user profile...')
  return id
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
