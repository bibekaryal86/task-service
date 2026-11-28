import type { TaskInstanceDto } from 'task-service-common'

export type GroupKey = 'over' | 'today' | 'next' | 'done'
export type Groups = Record<GroupKey, TaskInstanceDto[]>

export type Toast = { message: string; undo?: () => void }

export type MemberLite = { id: string; name: string; email: string; color: string }
export type MembersLiteContextValue = { me: string; members: MemberLite[]; get: (id: string) => MemberLite }
