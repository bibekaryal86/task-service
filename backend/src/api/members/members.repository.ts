import { asc, eq } from 'drizzle-orm'

import type { Member, MemberCreate, MemberUpdate } from '@/api/members/members.types'
import { db } from '@/database/drizzle'
import type { Repository } from '@/database/repository'
import { members } from '@/database/schema'
import { runAsActor, type Tx } from '@/lib/actor'
import { type PaginatedResult } from '@/types'

export class MembersRepository implements Repository<Member, MemberCreate, MemberUpdate> {
  constructor(private readonly database: typeof db = db) {}

  async create(member: MemberCreate, actorId: number): Promise<Member> {
    return runAsActor(actorId, undefined, async (tx) => {
      const [created] = await tx.insert(members).values(member).returning()
      if (!created) throw new Error('Failed to create member')
      return created
    })
  }

  async readAll(): Promise<Member[]> {
    return this.database.select().from(members)
  }

  async read(pageNumber: number, perPage: number): Promise<PaginatedResult<Member>> {
    pageNumber = Math.max(1, pageNumber)
    perPage = Math.max(1, perPage)

    const [totalItems, data] = await Promise.all([
      this.database.$count(members),
      this.database
        .select()
        .from(members)
        .orderBy(asc(members.name), asc(members.id)) // id as tiebreaker keeps pages stable
        .limit(perPage)
        .offset((pageNumber - 1) * perPage),
    ])

    const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / perPage)

    return {
      content: data,
      pagination: {
        totalItems,
        totalPages,
        pageNumber,
        perPage,
      },
    }
  }

  async readOne(id: bigint, tx?: Tx): Promise<Member | null> {
    const [member] = await (tx || this.database).select().from(members).where(eq(members.id, id)).limit(1)
    return member ?? null
  }

  async readByEmail(email: string, tx?: Tx): Promise<Member | null> {
    const [member] = await (tx ?? this.database).select().from(members).where(eq(members.email, email)).limit(1)
    return member ?? null // email is CITEXT, so the match is case-insensitive
  }

  async update(id: bigint, changes: MemberUpdate, actorId: number): Promise<Member | null> {
    return runAsActor(actorId, undefined, async (tx) => {
      const [updated] = await tx
        .update(members)
        .set({ ...changes })
        .where(eq(members.id, id))
        .returning()
      return updated ?? null
    })
  }

  async delete(id: bigint, actorId: number): Promise<boolean> {
    return runAsActor(actorId, undefined, async (tx) => {
      const [deleted] = await tx.delete(members).where(eq(members.id, id)).returning({ id: members.id })
      return deleted !== undefined
    })
  }
}
