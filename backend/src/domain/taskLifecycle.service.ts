import { DateTime } from 'luxon'

import type { MembersRepository } from '@/api/members/members.repository'
import type { Member } from '@/api/members/members.types'
import type { NotificationConfigsRepository } from '@/api/notificationConfigs/notificationConfigs.repository'
import type { TaskInstanceItemsRepository } from '@/api/taskInstances/taskInstanceItems.repository'
import type { TaskInstancesRepository } from '@/api/taskInstances/taskInstances.repository'
import type { TaskInstance } from '@/api/taskInstances/taskInstances.types'
import type { TaskItemsRepository } from '@/api/tasks/taskItems.repository'
import type { TasksRepository } from '@/api/tasks/tasks.repository'
import type { CreatedTask, Task, TaskCreateInput } from '@/api/tasks/tasks.types'
import { BadRequestError } from '@/errors'
import { runAsActor, type Tx } from '@/lib/actor'
import { generateOccurrences } from '@/scheduling/recurrence'
import type { Caller } from '@/types'

export const HORIZON_DAYS = 90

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
    return runAsActor(caller.actorId, undefined, async (tx) => {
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
   * Creates the missing instances (and their checklist rows) for a task up to the horizon.
   * Idempotent, so the materializer in step 3 calls this same method.
   */
  async generateInstances(
    task: Task,
    timeZone: string,
    actorId: number,
    tx: Tx,
    now = new Date(),
    horizonDays = HORIZON_DAYS,
  ): Promise<{ createdInstances: TaskInstance[]; createdInstanceItemsCount: number }> {
    if (!task.isActive) return { createdInstances: [], createdInstanceItemsCount: 0 }

    // Past occurrences are not backfilled, except for one-off tasks, which always get their single instance.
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

    const instances = await this.instancesRepo.createMany(task.id, dates, task.assignedTo, actorId, tx)
    const instanceItemsCount = await this.instanceItemsRepo.createForInstances(
      task.id,
      instances.map((i) => i.id),
      actorId,
      tx,
    )
    return { createdInstances: instances, createdInstanceItemsCount: instanceItemsCount }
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
}
