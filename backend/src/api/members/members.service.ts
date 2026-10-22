import type { MemberCreateRequest, MemberUpdateRequest } from 'task-service-common'

import { MembersRepository } from '@/api/members/members.repository'
import type { Member } from '@/api/members/members.types'
import type { membersCache } from '@/config/cache'
import type { PaginatedResult } from '@/types'

export class MembersService {
  private loading?: Promise<readonly Member[]> | undefined
  private generation = 0

  constructor(
    private readonly repo: MembersRepository,
    private readonly cache: typeof membersCache,
  ) {}

  async createMember(dto: MemberCreateRequest): Promise<Member> {
    const member = await this.repo.create({
      name: dto.name,
      email: dto.email,
      timezone: dto.timezone,
    })
    this.invalidate()
    return member
  }

  /** Client-facing. Always hits the repo; paginated in the DB. */
  readMembers(pageNumber: number, perPage: number): Promise<PaginatedResult<Member>> {
    return this.repo.read(pageNumber, perPage)
  }

  /** Internal/worker-facing. Full snapshot, served from cache when possible. */
  async readAllMembers(): Promise<readonly Member[]> {
    const cached = this.cache.getAll()
    if (cached && cached.length > 0) return cached

    this.loading ??= this.loadSnapshot()
    return this.loading
  }

  async readMember(id: bigint, _includeHistory: boolean): Promise<Member | null> {
    // check if it is in the cache first
    const cached = this.cache.get(id)
    if (cached) return cached
    // if not, read from the repo
    return this.repo.readOne(id)
  }

  async updateMember(id: bigint, dto: MemberUpdateRequest): Promise<Member | null> {
    const member = await this.repo.update(id, {
      name: dto.name,
      email: dto.email,
      timezone: dto.timezone,
    })
    this.invalidate()
    return member
  }

  async deleteMember(id: bigint): Promise<boolean> {
    const deleted = await this.repo.delete(id)
    if (deleted) this.invalidate()
    return deleted
  }

  private invalidate(): void {
    this.generation++
    this.loading = undefined
    this.cache.clear()
  }

  private loadSnapshot(): Promise<readonly Member[]> {
    const gen = this.generation
    const promise: Promise<readonly Member[]> = (async () => {
      const all = await this.repo.readAll()
      if (gen === this.generation) {
        for (const member of all) this.cache.set(member.id, member)
      }
      return all
    })().finally(() => {
      if (this.loading === promise) this.loading = undefined
    })
    return promise
  }
}
