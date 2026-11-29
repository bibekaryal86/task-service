import type { MemberDto, TaskInstanceDto } from 'task-service-common'

export type GroupKey = 'over' | 'today' | 'next' | 'done'
export type Groups = Record<GroupKey, TaskInstanceDto[]>
export type RowMenuTarget = { taskInstance: TaskInstanceDto; anchor: HTMLElement }
export type Toast = { message: string; undo?: () => void }

export type MemberDtoWithColor = { member: MemberDto; color: string }
export type MembersContextValue = {
  me: string
  members: MemberDtoWithColor[]
  get: (id: string) => MemberDtoWithColor
}
