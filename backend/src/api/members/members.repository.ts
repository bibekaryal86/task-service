import { asc, eq } from 'drizzle-orm'

import type { Member, MemberCreate, MemberUpdate } from '@/api/members/members.types'
import { db } from '@/database/drizzle'
import type { Repository } from '@/database/repository'
import { members } from '@/database/schema'
import { type PaginatedResult } from '@/types'

export class MembersRepository implements Repository<Member, MemberCreate, MemberUpdate, bigint> {
  constructor(private readonly database: typeof db = db) {}

  async create(member: MemberCreate): Promise<Member> {
    const [createdMember] = await this.database.insert(members).values(member).returning()

    if (!createdMember) {
      throw new Error('Failed to create member')
    }

    return createdMember
  }

  /** Internal/worker-facing. Full snapshot, served from cache when possible. */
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

  async readOne(_id: bigint): Promise<Member | null> {
    throw new Error('MembersRepository.readOne() is not implemented')
  }

  async update(id: bigint, changes: MemberUpdate): Promise<Member | null> {
    const [updatedMember] = await this.database
      .update(members)
      //.set({ ...changes, updatedAt: new Date() }) // updated_at trigger set in DB
      .set({ ...changes })
      .where(eq(members.id, id))
      .returning()

    return updatedMember ?? null
  }

  async delete(id: bigint): Promise<boolean> {
    const [deletedMember] = await this.database.delete(members).where(eq(members.id, id)).returning({ id: members.id })
    return deletedMember !== undefined
  }
}
