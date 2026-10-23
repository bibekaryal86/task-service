import type { MemberDto } from 'task-service-common'

import type { Member } from '@/api/members/members.types'

export const toMemberDTOs = (entities: Member[]): MemberDto[] => entities.map(toMemberDTO)

export const toMemberDTO = (entity: Member): MemberDto => ({
  id: entity.id.toString(),
  name: entity.name,
  email: entity.email,
  timezone: entity.timezone,
  createdAt: entity.createdAt.toISOString(),
  updatedAt: entity.updatedAt.toISOString(),
})
