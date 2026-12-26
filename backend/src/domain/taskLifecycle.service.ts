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
import type { Caller } from '@/types'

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
  async createTask(input: TaskCreateInput, caller: Caller): Promise<CreatedTask> {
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

      // Remove pending instances before updating the task.
      // This prevents tasks_window_guard from rejecting the update.
      // Completed instances are preserved.
      const replacePending = next.isActive && (scheduleChanged || activated)

      if (replacePending) {
        await this.instancesRepo.deletePending(id, tx)
      }

      const updated = await this.tasksRepo.update(id, changes, actorId, tx)

      if (!updated) return null

      // If only the assignee changed, preserve the pending instance
      // and update its assignee instead of recreating it.
      if (assigneeChanged && !replacePending) {
        await this.instancesRepo.reassignFuturePending(id, current.assignedTo, next.assignedTo, now, actorId, tx)
      }

      if (resync) {
        await this.generateInstances(updated, assignee.timezone, actorId, tx)
      }

      return updated
    })
  }

  /**
   * Calculates the next occurrence date based on the last completed instance,
   * or the task's start date if no instance has been completed.
   * Pure, no database access.
   */
  occurrenceDate(task: Task, completedDate: Date | null, timeZone: string): Date {
    if (!completedDate) return DateTime.fromJSDate(task.startDate, { zone: timeZone }).toJSDate()
    return DateTime.fromJSDate(completedDate, { zone: timeZone }).plus({ days: task.recurrence }).toJSDate()
  }

  /**
   * Calculates the next occurrence date after a skipped instance: its due date plus the recurrence, repeated until
   * the day is not over yet for the assignee, so a late skip leaves no backlog.
   * Pure, no database access.
   */
  dateAfterSkip(
    skipped: Pick<TaskInstance, 'dueDate' | 'originalDueDate'>,
    recurrence: number,
    timeZone: string,
    now: Date,
  ): Date {
    const due = DateTime.fromJSDate(skipped.dueDate, { zone: timeZone })
    if (!due.isValid) throw new Error(`Invalid timezone: ${timeZone}`) // no date would ever be usable below
    const today = DateTime.fromJSDate(now, { zone: timeZone }).startOf('day')
    // The original date is taken, and is later than the due date if the instance was rescheduled to an earlier one
    const isUsable = (date: DateTime) => date >= today && date.toJSDate() > skipped.originalDueDate

    let days = recurrence
    while (!isUsable(due.plus({ days }))) days += recurrence
    return due.plus({ days }).toJSDate()
  }

  async generateInstances(
    task: Task,
    timeZone: string,
    actorId: number,
    tx: Tx,
  ): Promise<{ createdInstances: TaskInstance[]; createdInstanceItemsCount: number }> {
    if (!task.isActive) {
      return { createdInstances: [], createdInstanceItemsCount: 0 }
    }

    const now = new Date()
    const lastClosed = await this.instancesRepo.readLatestClosed(task.id, tx)

    if (lastClosed) {
      const isOneTime = task.recurrence === 0
      if (isOneTime || (await this.instancesRepo.hasPendingAfter(task.id, lastClosed.originalDueDate, tx))) {
        return { createdInstances: [], createdInstanceItemsCount: 0 }
      }
    }

    let dueDate: Date
    if (lastClosed?.status === 'skipped') {
      dueDate = this.dateAfterSkip(lastClosed, task.recurrence, timeZone, now)
    } else {
      const lastCompleted = await this.instancesRepo.readLatestCompleted(task.id, tx)
      dueDate = this.occurrenceDate(task, lastCompleted?.completedAt ?? null, timeZone)
    }

    if (task.endDate && (dueDate > task.endDate || now > task.endDate)) {
      return { createdInstances: [], createdInstanceItemsCount: 0 }
    }

    const existing = await this.instancesRepo.readOriginalDueDates(task.id, dueDate, dueDate, tx)

    if (existing.length > 0) {
      return { createdInstances: [], createdInstanceItemsCount: 0 }
    }

    const createdInstances = await this.instancesRepo.createMany(task.id, [dueDate], task.assignedTo, actorId, tx)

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
  async materialize(taskId: bigint): Promise<number> {
    return withActor(SYSTEM_ACTOR_ID, async (tx) => {
      const task = await this.tasksRepo.lockOne(taskId, tx, true) // skip tasks being edited right now
      if (!task?.isActive) return 0
      const assignee = await this.membersRepo.readOne(task.assignedTo, tx)
      if (!assignee) return 0
      const { createdInstances } = await this.generateInstances(task, assignee.timezone, SYSTEM_ACTOR_ID, tx)
      return createdInstances.length
    })
  }
}
