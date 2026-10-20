import type { MemberDto } from 'task-service-common'

import type { Member } from '@/api/members/members.types'

export const toMemberDTO = (entities: Member[]): MemberDto[] =>
  entities.map((m) => ({
    id: m.id.toString(),
    name: m.name,
    email: m.email,
    timezone: m.timezone,
    createdAt: m.createdAt.toISOString(),
    updatedAt: m.updatedAt.toISOString(),
  }))
