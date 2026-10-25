import type { MemberCreateRequest, MemberUpdateRequest } from 'task-service-common'

import { MembersRepository } from '@/api/members/members.repository'
import type { Member } from '@/api/members/members.types'
import type { membersCache } from '@/config/cache'
import type { AuditLogsRepository } from '@/database/repository/audit'
import type { AuditLog } from '@/database/schema'
import type { PaginatedResult } from '@/types'

export class MembersService {
  private loading?: Promise<readonly Member[]> | undefined
  private generation = 0

  constructor(
    private readonly repo: MembersRepository,
    private readonly auditRepo: AuditLogsRepository,
    private readonly cache: typeof membersCache,
  ) {}

  async createMember(dto: MemberCreateRequest, actorId: number): Promise<Member> {
    const member = await this.repo.create(
      {
        name: dto.name,
        email: dto.email,
        timezone: dto.timezone,
      },
      actorId,
    )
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

  async readMember(id: bigint, includeHistory: boolean): Promise<{ member: Member; history?: AuditLog[] } | null> {
    const [member, history] = await Promise.all([
      this.repo.readOne(id),
      includeHistory ? this.auditRepo.readByRecord('members', id) : undefined,
    ])

    if (!member) return null
    return includeHistory ? { member, history: history ?? [] } : { member }
  }

  async updateMember(id: bigint, dto: MemberUpdateRequest, actorId: number): Promise<Member | null> {
    const member = await this.repo.update(
      id,
      {
        name: dto.name,
        email: dto.email,
        timezone: dto.timezone,
      },
      actorId,
    )
    this.invalidate()
    return member
  }

  async deleteMember(id: bigint, actorId: number): Promise<boolean> {
    const deleted = await this.repo.delete(id, actorId)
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
