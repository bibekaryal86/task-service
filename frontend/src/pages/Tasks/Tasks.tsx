import AddIcon from '@mui/icons-material/Add'
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Container,
  Snackbar,
  Stack,
  TablePagination,
  ToggleButton,
  Typography,
} from '@mui/material'
import React, { useMemo, useState } from 'react'
import {
  PAGE_DEFAULT_LIMIT,
  PAGE_MIN_DEFAULT,
  type ResponsePageInfo,
  taskEffortValues,
  taskPriorityValues,
} from 'task-service-common'

import { TaskDrawer } from './TaskDrawer'
import type { DrawerTarget } from './TaskDrawer'
import { TaskRow } from './TaskList'

import { useTaskActions } from '@/actions'
import { AutoCompleteMultiple, AutoCompleteSingle, ToggleGroupLabel } from '@/components'
import { useMembers } from '@/contexts'
import { useReadTaskAreas, useReadTasks } from '@/queries'
import { useTaskStore } from '@/stores'
import type { ActiveFilter, RecurrenceFilter, TaskFormValues } from '@/types'
import { buildTaskListParams } from '@/utils'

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

  const {
    taskFilterAssignedTo,
    taskFilterActive,
    taskFilterRecurrence,
    taskFilterTitle,
    taskFilterTaskArea,
    setTaskFilterAssignedTo,
    setTaskFilterActive,
    setTaskFilterRecurrence,
    setTaskFilterTitle,
    setTaskFilterTaskArea,
    resetTaskState,
  } = useTaskStore()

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

  const firstItem =
    pageInfo.totalItems === 0 ? 0 : ((pageInfo.pageNumber ?? pagination.pageNumber) - 1) * pagination.perPage + 1
  const lastItem = firstItem === 0 ? 0 : firstItem + tasks.length - 1

  const isFilterActive =
    (Boolean(taskFilterAssignedTo) && taskFilterAssignedTo !== 'all') ||
    (Boolean(taskFilterActive) && taskFilterActive !== 'all') ||
    (Boolean(taskFilterRecurrence) && taskFilterRecurrence !== 'all') ||
    Boolean(taskFilterTitle?.trim()) ||
    Boolean(taskFilterTaskArea?.length)

  const filterActiveChips = () => (
    <>
      <Chip
        label='Filters Active'
        size='small'
        color='primary'
        variant='outlined'
        sx={{ height: 25, fontSize: '0.875rem' }}
      />
      <Button
        size='small'
        color='primary'
        variant='outlined'
        disabled={!isFilterActive}
        onClick={resetTaskState}
        sx={{
          height: 25,
          minWidth: 0,
          px: 1.5,
          fontSize: '0.875rem',
          fontWeight: 'normal',
          lineHeight: 1,
          borderRadius: 10,
        }}
      >
        Clear filters
      </Button>
    </>
  )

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
        <Button variant='contained' startIcon={<AddIcon />} onClick={openCreate}>
          New task
        </Button>
      </Stack>
      <Stack direction='row' sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1.5, mb: 2 }}>
        <ToggleGroupLabel
          label='Assigned to'
          aria-label='Assigned to filter'
          value={taskFilterAssignedTo}
          onChange={(_, v: string | null) => v && setTaskFilterAssignedTo(v)}
        >
          <ToggleButton value='all' sx={{ textTransform: 'none', px: 1.5 }}>
            All
          </ToggleButton>
          {members.map((m) => (
            <ToggleButton key={m.id} value={m.id} sx={{ textTransform: 'none', px: 1.5 }}>
              {m.name}
            </ToggleButton>
          ))}
        </ToggleGroupLabel>
        <ToggleGroupLabel
          label='Active'
          aria-label='Active filter'
          value={taskFilterActive}
          onChange={(_, v: ActiveFilter | null) => v && setTaskFilterActive(v)}
        >
          <ToggleButton value='all' sx={{ textTransform: 'none', px: 1.5 }}>
            All
          </ToggleButton>
          <ToggleButton value='active' sx={{ textTransform: 'none', px: 1.5 }}>
            Active
          </ToggleButton>
          <ToggleButton value='inactive' sx={{ textTransform: 'none', px: 1.5 }}>
            Inactive
          </ToggleButton>
        </ToggleGroupLabel>
        <ToggleGroupLabel
          label='Recurrence'
          aria-label='Recurrence filter'
          value={taskFilterRecurrence}
          onChange={(_, v: RecurrenceFilter | null) => v && setTaskFilterRecurrence(v)}
        >
          <ToggleButton value='all' sx={{ textTransform: 'none', px: 1.5 }}>
            All
          </ToggleButton>
          <ToggleButton value='once' sx={{ textTransform: 'none', px: 1.5 }}>
            Once
          </ToggleButton>
          <ToggleButton value='recurring' sx={{ textTransform: 'none', px: 1.5 }}>
            Recurring
          </ToggleButton>
        </ToggleGroupLabel>
        <AutoCompleteMultiple
          value={taskFilterTaskArea || []}
          onChange={(tags: string[]) => setTaskFilterTaskArea(tags)}
          options={taskAreas || []}
          label='Task Areas'
          placeholder='Type and press Enter'
          size='small'
        />
        <AutoCompleteSingle
          value={taskFilterTitle || ''}
          onChange={(next) => setTaskFilterTitle(next)}
          label='Title'
          placeholder='Type and press Enter'
          size='small'
          sx={{ gridColumn: '1 / -1' }}
        />
      </Stack>

      {tasks.length === 0 ? (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
          <Typography color='text.secondary' sx={{ py: 3 }}>
            {isFilterActive
              ? 'No tasks match your filters.'
              : pageInfo.totalItems === 0
                ? 'No tasks yet. Create the first one with “New task”.'
                : 'No tasks on this page.'}
          </Typography>
          {isFilterActive && filterActiveChips()}
        </Box>
      ) : (
        <>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
            <Typography variant='body2' color='text.secondary'>
              Showing {firstItem}–{lastItem} of {pageInfo.totalItems} task{pageInfo.totalItems === 1 ? '' : 's'} · Page{' '}
              {pageInfo.pageNumber ?? pagination.pageNumber} of {pageInfo.totalPages}
            </Typography>
            {isFilterActive && filterActiveChips()}
          </Box>
          {tasks.map((t) => (
            <TaskRow key={t.id} task={t} onOpen={openEdit} />
          ))}
        </>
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
