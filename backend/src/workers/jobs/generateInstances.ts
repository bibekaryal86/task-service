import type { TasksRepository } from '@/api/tasks/tasks.repository'
import type { TaskLifecycleService } from '@/domain/taskLifecycle.service'
import { logger } from '@/lib/logger'

export async function generateInstancesJob(tasksRepo: TasksRepository, lifecycle: TaskLifecycleService) {
  const ids = await tasksRepo.readSchedulableIds()
  let created = 0
  let failed = 0

  for (const [index, id] of ids.entries()) {
    try {
      logger.debug({ taskId: id.toString(), progress: `${index + 1}/${ids.length}` }, 'Materializing...')
      created += await lifecycle.materialize(id)
    } catch (err) {
      failed++
      logger.error({ err, taskId: id.toString() }, 'Materialize failed...')
    }
  }
  return { tasks: ids.length, created, failed }
}
