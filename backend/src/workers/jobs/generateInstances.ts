import type { TasksRepository } from '@/api/tasks/tasks.repository'
import type { TaskLifecycleService } from '@/domain/taskLifecycle.service'
import { logger } from '@/lib/logger'

export async function generateInstancesJob(
  tasksRepo: TasksRepository,
  lifecycle: TaskLifecycleService,
  now = new Date(),
) {
  const ids = await tasksRepo.readSchedulableIds(now)
  let created = 0
  let failed = 0

  for (const id of ids) {
    try {
      created += await lifecycle.materialize(id, now) // one transaction per task
    } catch (err) {
      failed++ // one bad task (for example an invalid timezone) must not stop the others
      logger.error({ err, taskId: id.toString() }, 'Materialize failed')
    }
  }
  return { tasks: ids.length, created, failed }
}
