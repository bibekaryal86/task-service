import { DateTime } from 'luxon'

import type { MembersRepository } from '@/api/members/members.repository'
import type { Member } from '@/api/members/members.types'
import type { NotificationConfigsRepository } from '@/api/notificationConfigs/notificationConfigs.repository'
import type { TaskInstanceItemsRepository } from '@/api/taskInstances/taskInstanceItems.repository'
import type { TaskInstancesRepository } from '@/api/taskInstances/taskInstances.repository'
import type { TaskInstance } from '@/api/taskInstances/taskInstances.types'
import type { TaskItemsRepository } from '@/api/tasks/taskItems.repository'
import type { TasksRepository } from '@/api/tasks/tasks.repository'
import type { CreatedTask, Task, TaskCreateInput, TaskUpdate } from '@/api/tasks/tasks.types'
import { SYSTEM_ACTOR_ID } from '@/config/constants'
import { BadRequestError } from '@/errors'
import { type Tx, withActor } from '@/lib/actor'
import { generateOccurrences } from '@/scheduling/recurrence'
import type { Caller } from '@/types'

export const HORIZON_DAYS = 90
export const SYSTEM: Caller = { actorId: SYSTEM_ACTOR_ID, email: null }

export class TaskLifecycleService {
  constructor(
    private readonly tasksRepo: TasksRepository,
    private readonly itemsRepo: TaskItemsRepository,
    private readonly configsRepo: NotificationConfigsRepository,
    private readonly instancesRepo: TaskInstancesRepository,
    private readonly instanceItemsRepo: TaskInstanceItemsRepository,
    private readonly membersRepo: MembersRepository,
  ) {}

  /** Task, checklist, notification configs and the first instances, all or nothing. */
  async createTask(input: TaskCreateInput, caller: Caller, now = new Date()): Promise<CreatedTask> {
    return withActor(caller.actorId, async (tx) => {
      const assignee = await this.resolveAssignee(input.assignedTo, caller.email, tx)
      const { items, notificationConfigs, ...fields } = input

      const createdTask = await this.tasksRepo.create({ ...fields, assignedTo: assignee.id }, caller.actorId, tx)
      const createdItems = await this.itemsRepo.createMany(createdTask.id, items, caller.actorId, tx)
      const createdConfigs = await this.configsRepo.createMany(createdTask.id, notificationConfigs, caller.actorId, tx)
      const { createdInstances, createdInstanceItemsCount } = await this.generateInstances(
        createdTask,
        assignee.timezone,
        caller.actorId,
        tx,
        now,
      )

      return {
        task: createdTask,
        items: createdItems,
        notificationConfigs: createdConfigs,
        instances: createdInstances,
        instanceItemsCount: createdInstanceItemsCount,
      }
    })
  }

  /**
   * Edit a task and bring its future pending instances in line. Completed, skipped, rescheduled
   * and touched instances are history and are never modified.
   */
  async updateTask(id: bigint, changes: TaskUpdate, actorId: number, now = new Date()): Promise<Task | null> {
    return withActor(actorId, async (tx) => {
      const current = await this.tasksRepo.lockOne(id, tx)
      if (!current) return null

      const next: Task = {
        ...current,
        ...changes,
        description: changes.description === undefined ? current.description : changes.description,
        recurrence: changes.recurrence ?? current.recurrence,
        priority: changes.priority ?? current.priority,
        effort: changes.effort ?? current.effort,
        startDate: changes.startDate ?? current.startDate,
        endDate: changes.endDate === undefined ? current.endDate : changes.endDate,
        assignedTo: changes.assignedTo ?? current.assignedTo,
        isActive: changes.isActive ?? current.isActive,
        taskArea: changes.taskArea ?? current.taskArea,
      }
      const assignee = await this.membersRepo.readOne(next.assignedTo, tx)
      if (!assignee) throw new BadRequestError('Assignee not found')

      const scheduleChanged =
        next.recurrence !== current.recurrence ||
        next.startDate.getTime() !== current.startDate.getTime() ||
        next.endDate?.getTime() !== current.endDate?.getTime()
      const assigneeChanged = next.assignedTo !== current.assignedTo
      const activated = !current.isActive && next.isActive
      const resync = next.isActive && (scheduleChanged || assigneeChanged || activated)

      // Must run BEFORE the update: tasks_window_guard rejects a new window that strands instances.
      if (resync && (scheduleChanged || assigneeChanged)) {
        const { dates, to } = this.occurrenceDates(next, assignee.timezone, now)
        await this.instancesRepo.deleteStaleFuture(id, dates, now, to, actorId, tx)
      }

      const updated = await this.tasksRepo.update(id, changes, actorId, tx)
      if (!updated) return null

      if (assigneeChanged) {
        await this.instancesRepo.reassignFuturePending(id, current.assignedTo, next.assignedTo, now, actorId, tx)
      }
      if (resync) await this.generateInstances(updated, assignee.timezone, actorId, tx, now)

      return updated
    })
  }

  /** Occurrence dates a task should have between now and the horizon. Pure, no database access. */
  occurrenceDates(task: Task, timeZone: string, now: Date, horizonDays = HORIZON_DAYS) {
    const startOfToday = DateTime.fromJSDate(now, { zone: timeZone }).startOf('day').toJSDate()
    const from = task.recurrence === 'once' || task.startDate > startOfToday ? task.startDate : startOfToday
    const to = new Date(now.getTime() + horizonDays * 86_400_000)
    const dates = generateOccurrences({
      startDate: task.startDate,
      endDate: task.endDate,
      recurrence: task.recurrence,
      timeZone,
      from,
      to,
    })
    return { dates, from, to }
  }

  async generateInstances(
    task: Task,
    timeZone: string,
    actorId: number,
    tx: Tx,
    now = new Date(),
    horizonDays = HORIZON_DAYS,
  ): Promise<{ createdInstances: TaskInstance[]; createdInstanceItemsCount: number }> {
    if (!task.isActive) return { createdInstances: [], createdInstanceItemsCount: 0 }

    const { dates, from, to } = this.occurrenceDates(task, timeZone, now, horizonDays)
    const existing = new Set(
      (await this.instancesRepo.readOriginalDueDates(task.id, from, to, tx)).map((d) => d.getTime()),
    )
    const missing = dates.filter((d) => !existing.has(d.getTime()))

    const createdInstances = await this.instancesRepo.createMany(task.id, missing, task.assignedTo, actorId, tx)
    const createdInstanceItemsCount = await this.instanceItemsRepo.createForInstances(
      task.id,
      createdInstances.map((i) => i.id),
      actorId,
      tx,
    )
    return { createdInstances, createdInstanceItemsCount }
  }

  private async resolveAssignee(assignedTo: bigint | undefined, email: string | null, tx: Tx): Promise<Member> {
    const member =
      assignedTo !== undefined
        ? await this.membersRepo.readOne(assignedTo, tx)
        : email
          ? await this.membersRepo.readByEmail(email, tx)
          : null

    if (!member) {
      throw new BadRequestError(
        assignedTo !== undefined ? 'Assignee not found' : 'No member record matches your account. Specify assignedTo.',
      )
    }
    return member
  }

  /** Worker entry: top up one task to the horizon. Returns the number of instances created. */
  async materialize(taskId: bigint, now = new Date()): Promise<number> {
    return withActor(SYSTEM_ACTOR_ID, async (tx) => {
      const task = await this.tasksRepo.lockOne(taskId, tx, true) // skip tasks being edited right now
      if (!task?.isActive) return 0
      const assignee = await this.membersRepo.readOne(task.assignedTo, tx)
      if (!assignee) return 0
      const { createdInstances } = await this.generateInstances(task, assignee.timezone, SYSTEM_ACTOR_ID, tx, now)
      return createdInstances.length
    })
  }
}
