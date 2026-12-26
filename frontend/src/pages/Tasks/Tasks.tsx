import AddIcon from '@mui/icons-material/Add'
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Container,
  Snackbar,
  Stack,
  TablePagination,
  Typography,
} from '@mui/material'
import React, { useMemo, useState } from 'react'
import {
  PAGE_DEFAULT_LIMIT,
  PAGE_MIN_DEFAULT,
  permissions,
  type ResponsePageInfo,
  taskEffortValues,
  taskPriorityValues,
} from 'task-service-common'

import { TaskDrawer } from './TaskDrawer'
import type { DrawerTarget } from './TaskDrawer'
import { TaskFilter } from './TaskFilter.tsx'
import { TaskRow } from './TaskList'

import { useTaskActions } from '@/actions'
import { useMembers } from '@/contexts'
import { useReadTaskAreas, useReadTasks } from '@/queries'
import { useTaskStore } from '@/stores'
import type { TaskFormValues } from '@/types'
import { buildTaskListParams, useHasPermission } from '@/utils'

const emptyForm = (assignedTo: string): TaskFormValues => ({
  title: '',
  description: '',
  recurrence: '',
  priority: taskPriorityValues.medium,
  effort: taskEffortValues.medium,
  taskArea: [],
  assignedTo,
  startDate: '',
  endDate: '',
  isActive: true,
  items: [],
  notificationConfigs: [],
})

export const Tasks: React.FC = () => {
  const [pagination, setPagination] = useState({
    pageNumber: PAGE_MIN_DEFAULT,
    perPage: PAGE_DEFAULT_LIMIT,
  })

  const { taskFilterAssignedTo, taskFilterActive, taskFilterRecurrence, taskFilterTitle, taskFilterTaskArea } =
    useTaskStore()

  // Another filter gives another list, so start at its first page. Set while rendering, so the old page is never requested.
  const filters = JSON.stringify([
    taskFilterAssignedTo,
    taskFilterActive,
    taskFilterRecurrence,
    taskFilterTitle,
    taskFilterTaskArea,
  ])
  const [pagedFilters, setPagedFilters] = useState(filters)
  if (filters !== pagedFilters) {
    setPagedFilters(filters)
    setPagination((prev) => ({ ...prev, pageNumber: PAGE_MIN_DEFAULT }))
  }

  const canCreate = useHasPermission(permissions.tasks.create)

  const [target, setTarget] = useState<DrawerTarget | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  const actions = useTaskActions(setToast)

  const { data, isLoading, error } = useReadTasks(
    buildTaskListParams(
      pagination.pageNumber,
      pagination.perPage,
      taskFilterAssignedTo,
      taskFilterActive,
      taskFilterRecurrence,
      taskFilterTitle,
      taskFilterTaskArea,
    ),
  )
  const { data: taskAreasData } = useReadTaskAreas()
  const taskAreas = useMemo(() => taskAreasData?.taskAreas ?? [], [taskAreasData])
  const { members: membersData, me } = useMembers()
  const members = useMemo(() => membersData.map(({ member }) => member), [membersData])

  const tasks = useMemo(() => data?.tasks ?? [], [data])

  const pageInfo = useMemo((): ResponsePageInfo => {
    if (!data) {
      return {
        totalItems: 0,
        totalPages: 0,
        pageNumber: pagination.pageNumber,
        perPage: pagination.perPage,
      }
    }

    return {
      totalItems: data.pageInfo.totalItems || 0,
      totalPages: data.pageInfo.totalPages || 0,
      pageNumber: pagination.pageNumber || PAGE_MIN_DEFAULT,
      perPage: pagination.perPage || PAGE_DEFAULT_LIMIT,
    }
  }, [data, pagination])

  const isFilterActive =
    (Boolean(taskFilterAssignedTo) && taskFilterAssignedTo !== 'all') ||
    (Boolean(taskFilterActive) && taskFilterActive !== 'all') ||
    (Boolean(taskFilterRecurrence) && taskFilterRecurrence !== 'all') ||
    Boolean(taskFilterTitle?.trim()) ||
    Boolean(taskFilterTaskArea?.length)

  const editTask = target?.kind === 'edit' ? tasks.find((t) => t.id === target.id) : undefined

  const openCreate = () => {
    const assignee = members.some((m) => m.id === me) ? me : ''
    setTarget({ kind: 'create', initial: emptyForm(assignee) })
    setDrawerOpen(true)
  }

  const openEdit = (id: string) => {
    setTarget({ kind: 'edit', id })
    setDrawerOpen(true)
  }

  const handlePageChange = (_: unknown, zeroBasedPage: number) =>
    setPagination((prev) => ({ ...prev, pageNumber: zeroBasedPage + 1 }))

  const handlePerPageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPagination(() => ({ perPage: Number(e.target.value), pageNumber: PAGE_MIN_DEFAULT }))
  }

  if (isLoading) {
    return (
      <Box sx={{ display: 'grid', placeItems: 'center', py: 10 }}>
        <CircularProgress />
      </Box>
    )
  }

  if (error) {
    return (
      <Container maxWidth={false} sx={{ maxWidth: 980, py: 2 }}>
        <Alert severity='error'>Couldn’t load tasks: {error.message}</Alert>
      </Container>
    )
  }

  return (
    <Container maxWidth={false} sx={{ maxWidth: 980, py: 2 }}>
      <Stack direction='row' sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1.5, mb: 1.75 }}>
        <Typography variant='h5' component='h1' sx={{ flex: 1, fontWeight: 700, fontSize: 20 }}>
          Tasks
        </Typography>
        {canCreate && (
          <Button variant='contained' startIcon={<AddIcon />} onClick={openCreate}>
            New task
          </Button>
        )}
      </Stack>

      <TaskFilter
        members={members}
        taskAreas={taskAreas}
        tasksLength={tasks.length}
        pageInfo={pageInfo}
        pagination={pagination}
      />

      {tasks.length === 0 ? (
        <Typography color='text.secondary' sx={{ py: 3 }}>
          {isFilterActive ? 'No tasks match your filters.' : 'No tasks to show.'}
        </Typography>
      ) : (
        tasks.map((t) => <TaskRow key={t.id} task={t} onOpen={openEdit} />)
      )}

      {pageInfo.totalItems > 0 && (
        <TablePagination
          component='div'
          count={pageInfo.totalItems}
          page={(pageInfo.pageNumber ?? pagination.pageNumber) - 1}
          rowsPerPage={pagination.perPage}
          rowsPerPageOptions={[50, 100, 150, 200, 250]}
          onPageChange={handlePageChange}
          onRowsPerPageChange={handlePerPageChange}
        />
      )}
      <TaskDrawer
        open={drawerOpen}
        target={target}
        members={members}
        listTask={editTask}
        actions={actions}
        onClose={() => setDrawerOpen(false)}
        taskAreas={taskAreas}
      />
      <Snackbar
        open={!!toast}
        autoHideDuration={4000}
        onClose={(_, reason) => reason !== 'clickaway' && setToast(null)}
        message={toast}
      />
    </Container>
  )
}
