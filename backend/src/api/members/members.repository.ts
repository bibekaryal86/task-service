import { eq } from 'drizzle-orm'

import type { Member, MemberCreate, MemberUpdate } from '@/api/members/members.types'
import { db } from '@/database/drizzle'
import type { Repository } from '@/database/repository'
import { members } from '@/database/schema'

export class MembersRepository implements Repository<Member, MemberCreate, MemberUpdate, bigint> {
  constructor(private readonly database: typeof db = db) {}

  async create(member: MemberCreate): Promise<Member> {
    const [createdMember] = await this.database.insert(members).values(member).returning()

    if (!createdMember) {
      throw new Error('Failed to create member')
    }

    return createdMember
  }

  async readAll(): Promise<Member[]> {
    return this.database.select().from(members)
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
